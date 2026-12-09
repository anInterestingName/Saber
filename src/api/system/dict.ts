import request from '@/axios';
import { t } from '@/lang';
import type { BladeResponse, DictionaryItem } from '@/types/option';
import type { PageResult } from '@/types/list';
import type { TreeNode } from '@/types/tree';
import { createReferenceCache } from '@/utils/referenceCache';

export interface DictRecord extends TreeNode {
  id: string;
  parentId: string;
  code: string;
  dictKey: string;
  dictValue: string;
  dictValueEn?: string;
  sort: number;
  remark?: string;
  title: string;
  label: string;
  value: string;
  children?: DictRecord[];
}

export interface DictQuery {
  code?: string;
  dictValue?: string;
  remark?: string;
  parentId?: string;
}

interface DictDTO {
  id: string;
  parent_id: string;
  code: string;
  dict_key: string;
  dict_value: string;
  dict_value_en?: string;
  sort: number;
  remark?: string;
}

type CacheInvalidator = (codes?: readonly string[]) => void;
const cacheInvalidators = new Set<CacheInvalidator>();

export const registerDictionaryCacheInvalidator = (invalidator: CacheInvalidator) => {
  cacheInvalidators.add(invalidator);
  return () => cacheInvalidators.delete(invalidator);
};

const clearDictionaryCache = (codes?: readonly string[]) => {
  cacheInvalidators.forEach(invalidator => invalidator(codes));
};

const fromDTO = (dto: DictDTO): DictRecord => {
  if (typeof dto.id !== 'string' || !dto.id) {
    throw new Error(t('errors.api.dictInvalidId'));
  }
  const dictValue = dto.dict_value ?? '';
  return {
    id: dto.id,
    parentId: dto.parent_id && dto.parent_id !== '0' ? dto.parent_id : '0',
    code: dto.code ?? '',
    dictKey: String(dto.dict_key ?? ''),
    dictValue,
    dictValueEn: dto.dict_value_en,
    sort: Number(dto.sort ?? 0),
    remark: dto.remark,
    title: dictValue,
    label: dictValue,
    value: dto.id,
  };
};

const compareDictRecords = (a: DictRecord, b: DictRecord) => {
  const sortDiff = (a.sort ?? 0) - (b.sort ?? 0);
  if (sortDiff !== 0) return sortDiff;
  if (/^\d+$/.test(a.id) && /^\d+$/.test(b.id) && a.id.length !== b.id.length) {
    return a.id.length - b.id.length;
  }
  return a.id.localeCompare(b.id);
};

const dictRecordsCache = createReferenceCache<DictRecord[]>();

export const invalidateDictRecordsCache = () => {
  dictRecordsCache.invalidate();
};

const fetchAllDictRecordsRemote = async (
  query: {
    code?: string;
    dictValue?: string;
    parentId?: string;
    exactCode?: boolean;
    silentError?: boolean;
    signal?: AbortSignal;
  } = {}
): Promise<DictRecord[]> => {
  const size = 200;
  let current = 1;
  let scanned = 0;
  const allRecords: DictRecord[] = [];
  const seenIds = new Set<string>();

  while (true) {
    const response = await request<BladeResponse<PageResult<DictDTO>>>({
      url: '/blade-system/dict/list',
      method: 'get',
      signal: query.signal,
      meta: query.silentError ? { silentError: true } : undefined,
      params: {
        current,
        size,
        code: query.code?.trim() || undefined,
        exact_code: query.exactCode || undefined,
        dict_value: query.dictValue?.trim() || undefined,
        parent_id: query.parentId?.trim() || undefined,
      },
    });
    const page = response.data.data;
    const records = Array.isArray(page?.records) ? page.records.map(fromDTO) : [];
    scanned += records.length;
    for (const record of records) {
      if (!seenIds.has(record.id)) {
        seenIds.add(record.id);
        allRecords.push(record);
      }
    }
    const total = Number(page?.total ?? 0);
    const effectiveSize = Number(page?.size) > 0 ? Number(page.size) : size;
    if (!records.length || scanned >= total || records.length < effectiveSize) {
      break;
    }
    current += 1;
  }

  return allRecords;
};

export const fetchAllDictRecords = async (
  query: {
    code?: string;
    dictValue?: string;
    parentId?: string;
    exactCode?: boolean;
    silentError?: boolean;
    force?: boolean;
    signal?: AbortSignal;
  } = {}
): Promise<DictRecord[]> => {
  const isUnfiltered =
    !query.code?.trim() &&
    !query.dictValue?.trim() &&
    !query.parentId?.trim() &&
    !query.exactCode;
  if (isUnfiltered) {
    return dictRecordsCache.getOrLoad(
      'dict:all',
      () => fetchAllDictRecordsRemote({ silentError: query.silentError }),
      { force: query.force, signal: query.signal }
    );
  }
  return fetchAllDictRecordsRemote(query);
};

export const buildDictTree = (records: DictRecord[]): DictRecord[] => {
  const sorted = [...records].sort(compareDictRecords);
  const nodeMap = new Map<string, DictRecord>();

  for (const item of sorted) {
    const cloned: DictRecord = { ...item };
    delete cloned.children;
    nodeMap.set(cloned.id, cloned);
  }

  const roots: DictRecord[] = [];
  for (const node of nodeMap.values()) {
    const parentId = node.parentId && node.parentId !== '0' ? node.parentId : '0';
    if (parentId !== '0') {
      const parent = nodeMap.get(parentId);
      if (parent) {
        if (!parent.children) parent.children = [];
        parent.children.push(node);
        continue;
      }
    }
    roots.push(node);
  }

  return roots;
};

const filterDictTree = (
  nodes: DictRecord[],
  codeKeyword: string,
  valueKeyword: string,
  remarkKeyword: string
): DictRecord[] => {
  if (!codeKeyword && !valueKeyword && !remarkKeyword) return nodes;
  const result: DictRecord[] = [];

  for (const node of nodes) {
    const matchCode = !codeKeyword || node.code.toLowerCase().includes(codeKeyword);
    const matchValue =
      !valueKeyword ||
      node.dictValue.toLowerCase().includes(valueKeyword) ||
      Boolean(node.dictValueEn?.toLowerCase().includes(valueKeyword));
    const matchRemark = !remarkKeyword || (node.remark ?? '').toLowerCase().includes(remarkKeyword);
    const selfMatched = matchCode && matchValue && matchRemark;

    const filteredChildren = node.children
      ? filterDictTree(node.children, codeKeyword, valueKeyword, remarkKeyword)
      : [];

    if (selfMatched) {
      // 分类根节点命中且未限定更细子项关键字时保留完整子项，便于展开查看整个字典分组。
      const cloned: DictRecord = { ...node };
      if (filteredChildren.length > 0) {
        cloned.children = filteredChildren;
      } else if (node.children?.length && !valueKeyword && !remarkKeyword) {
        cloned.children = node.children.map(child => ({ ...child }));
      } else {
        delete cloned.children;
      }
      result.push(cloned);
    } else if (filteredChildren.length > 0) {
      result.push({
        ...node,
        children: filteredChildren,
      });
    }
  }

  return result;
};

export function getList<T extends TreeNode = DictRecord>(
  query?: DictQuery & { force?: boolean; signal?: AbortSignal }
): Promise<{ data: BladeResponse<T[]> & { success: boolean } }>;
export async function getList(query: DictQuery & { force?: boolean; signal?: AbortSignal } = {}) {
  const codeKeyword = query.code?.trim().toLowerCase() ?? '';
  const valueKeyword = query.dictValue?.trim().toLowerCase() ?? '';
  const remarkKeyword = query.remark?.trim().toLowerCase() ?? '';

  // 拉取全量字典后再构树过滤，确保子项命中时能保留其父级分类节点。
  const records = await fetchAllDictRecords({ force: query.force, signal: query.signal });
  const fullTree = buildDictTree(records);
  const filteredTree = filterDictTree(fullTree, codeKeyword, valueKeyword, remarkKeyword);

  return {
    data: {
      code: 200,
      success: true,
      msg: '',
      data: filteredTree,
    },
  };
}

export function getDictTree<T extends TreeNode = DictRecord>(config?: {
  force?: boolean;
  silentError?: boolean;
  signal?: AbortSignal;
}): Promise<{
  data: BladeResponse<T[]>;
}>;
export async function getDictTree(config?: {
  force?: boolean;
  silentError?: boolean;
  signal?: AbortSignal;
}) {
  const records = await fetchAllDictRecords(config);
  const tree = buildDictTree(records);
  return {
    data: {
      code: 200,
      msg: '',
      data: tree,
    },
  };
}

export const getFreshDict = async (id: string, code?: string): Promise<DictRecord | null> => {
  const records = await fetchAllDictRecords({ code, force: true });
  const found = records.find(item => item.id === id);
  if (found) return { ...found };
  if (code) {
    const allRecords = await fetchAllDictRecords({ force: true });
    const fallback = allRecords.find(item => item.id === id);
    return fallback ? { ...fallback } : null;
  }
  return null;
};

export function getDict<T = DictRecord>(
  id: string,
  code?: string
): Promise<{ data: BladeResponse<T> }>;
export async function getDict(id: string, code?: string) {
  const record = await getFreshDict(id, code);
  if (!record) {
    throw new Error(t('errors.api.dictNotFound'));
  }
  return {
    data: {
      code: 200,
      msg: '',
      data: record,
    },
  };
}

export const getDictionary = async (code: string): Promise<{ data: BladeResponse<DictionaryItem[]> }> => {
  const trimmedCode = code.trim();
  if (!trimmedCode) {
    return {
      data: {
        code: 200,
        msg: '',
        data: [],
      },
    };
  }
  const records = await fetchAllDictRecords({
    code: trimmedCode,
    exactCode: true,
    silentError: true,
  });
  const items: DictionaryItem[] = records
    .filter(
      record =>
        record.code === trimmedCode && record.parentId !== '0' && record.dictKey !== '-1'
    )
    .sort(compareDictRecords)
    .map(record => ({
      dictKey: record.dictKey,
      dictValue: record.dictValue,
      dictValueEn: record.dictValueEn,
    }));

  return {
    data: {
      code: 200,
      msg: '',
      data: items,
    },
  };
};

const submit = async (row: Partial<DictRecord>, previousCode?: string) => {
  const parentId = row.parentId && row.parentId !== '0' ? String(row.parentId) : '0';
  const rawKey = row.dictKey !== undefined && row.dictKey !== null ? String(row.dictKey).trim() : '';
  const dictKey = parentId === '0' && rawKey === '' ? '-1' : rawKey;
  const code = row.code?.trim() ?? '';

  const response = await request<BladeResponse<{ id: string }>>({
    url: '/blade-system/dict/submit',
    method: 'post',
    data: {
      id: row.id,
      parent_id: parentId,
      code,
      dict_key: dictKey,
      dict_value: row.dictValue?.trim(),
      dict_value_en: row.dictValueEn?.trim(),
      sort: Number(row.sort ?? 0),
      remark: row.remark?.trim(),
    },
  });
  dictRecordsCache.invalidate();
  clearDictionaryCache(code && (!row.id || previousCode) ? [previousCode || code, code] : undefined);
  return response;
};

export const add = submit;
export const update = submit;

export const remove = async (ids: string) => {
  const response = await request<BladeResponse<{ affected: number }>>({
    url: '/blade-system/dict/remove',
    method: 'post',
    params: { ids },
  });
  dictRecordsCache.invalidate();
  clearDictionaryCache();
  return response;
};
