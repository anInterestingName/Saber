import request from '@/axios';
import { t } from '@/lang';
import type { BladeResponse } from '@/types/option';
import type { PageResult } from '@/types/list';
import { createReferenceCache, type ReferenceCacheLoadOptions } from '@/utils/referenceCache';

export interface PostRecord {
  id: string;
  tenantId?: string;
  category: number;
  postCode: string;
  postName: string;
  sort: number;
  remark?: string;
  status?: number;
}

export interface PostQuery {
  category?: number;
  postCode?: string;
  postName?: string;
}

interface PostDTO {
  id: string;
  tenant_id: string;
  category: number;
  post_code: string;
  post_name: string;
  sort: number;
  remark?: string;
  status: number;
}

const fromDTO = (dto: PostDTO): PostRecord => {
  if (typeof dto.id !== 'string' || !dto.id) {
    throw new Error(t('errors.api.postInvalidId'));
  }
  return {
    id: dto.id,
    tenantId: dto.tenant_id,
    category: Number(dto.category ?? 1),
    postCode: dto.post_code ?? '',
    postName: dto.post_name ?? '',
    sort: Number(dto.sort ?? 0),
    remark: dto.remark,
    status: dto.status !== undefined ? Number(dto.status) : 1,
  };
};

const comparePostRecords = (a: PostRecord, b: PostRecord) => {
  const sortDiff = (a.sort ?? 0) - (b.sort ?? 0);
  if (sortDiff !== 0) return sortDiff;
  if (/^\d+$/.test(a.id) && /^\d+$/.test(b.id) && a.id.length !== b.id.length) {
    return a.id.length - b.id.length;
  }
  return a.id.localeCompare(b.id);
};

export const splitPostIds = (postId?: string | string[]): string[] => {
  if (!postId) return [];
  const rawItems = Array.isArray(postId) ? postId : postId.split(',');
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of rawItems) {
    const trimmed = String(item ?? '').trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
};

export const joinPostIds = (postIds?: string | string[]): string => splitPostIds(postIds).join(',');

export const getList = async (current: number, size: number, params: PostQuery = {}) => {
  const response = await request<BladeResponse<PageResult<PostDTO>>>({
    url: '/blade-system/post/list',
    method: 'get',
    params: {
      current,
      size,
      post_code: params.postCode?.trim() || undefined,
      post_name: params.postName?.trim() || undefined,
      category:
        params.category !== undefined && params.category !== null ? params.category : undefined,
    },
  });

  const page = response.data.data;
  const records = Array.isArray(page?.records) ? page.records.map(fromDTO) : [];
  const total = Number(page?.total ?? 0);

  return {
    ...response,
    data: {
      ...response.data,
      data: {
        ...page,
        records,
        total,
      },
    },
  };
};

const fetchAllPosts = async (params: PostQuery = {}): Promise<PostRecord[]> => {
  const size = 200;
  let current = 1;
  let scanned = 0;
  const allRecords: PostRecord[] = [];
  const seenIds = new Set<string>();

  while (true) {
    const response = await getList(current, size, params);
    const page = response.data.data;
    const records = page.records;
    scanned += records.length;
    for (const record of records) {
      if (!seenIds.has(record.id)) {
        seenIds.add(record.id);
        allRecords.push(record);
      }
    }
    const effectiveSize = Number(page.size) > 0 ? Number(page.size) : size;
    if (!records.length || scanned >= page.total || records.length < effectiveSize) {
      break;
    }
    current += 1;
  }

  return allRecords;
};

const postListCache = createReferenceCache<PostRecord[]>();

export function getPostList<T = PostRecord>(
  _tenantId?: string,
  config?: ReferenceCacheLoadOptions
): Promise<{ data: BladeResponse<T[]> & { success: boolean } }>;
export async function getPostList(_tenantId?: string, config?: ReferenceCacheLoadOptions) {
  const records = await postListCache.getOrLoad(
    _tenantId?.trim() || 'post:all',
    async () => {
      const allRecords = await fetchAllPosts();
      allRecords.sort(comparePostRecords);
      return allRecords;
    },
    config
  );
  return {
    data: {
      code: 200,
      success: true,
      msg: '',
      data: records.map(item => ({ ...item })),
    },
  };
}

/** 后端无独立岗位详情接口，分页拉取定位字符串 ID 对应的最新岗位记录。 */
export const getFreshPost = async (id: string, postCode?: string): Promise<PostRecord | null> => {
  const trimmedCode = postCode?.trim();
  if (trimmedCode) {
    const filteredRecords = await fetchAllPosts({ postCode: trimmedCode });
    const found = filteredRecords.find(item => item.id === id);
    if (found) return { ...found };
  }
  const allRecords = await fetchAllPosts();
  const matched = allRecords.find(item => item.id === id);
  return matched ? { ...matched } : null;
};

export function getDetail<T = PostRecord>(
  id: string,
  postCode?: string
): Promise<{ data: BladeResponse<T> }>;
export async function getDetail(id: string, postCode?: string) {
  const record = await getFreshPost(id, postCode);
  if (!record) {
    throw new Error(t('errors.api.postNotFound'));
  }
  return {
    data: {
      code: 200,
      msg: '',
      data: record,
    },
  };
}

export const remove = async (ids: string) => {
  const response = await request<BladeResponse<{ affected: number }>>({
    url: '/blade-system/post/remove',
    method: 'post',
    params: { ids },
  });
  postListCache.invalidate();
  return response;
};

const submit = async (row: Partial<PostRecord>) => {
  const response = await request<BladeResponse<{ id: string }>>({
    url: '/blade-system/post/submit',
    method: 'post',
    data: {
      id: row.id,
      category: Number(row.category ?? 1),
      post_code: row.postCode?.trim(),
      post_name: row.postName?.trim(),
      sort: Number(row.sort ?? 0),
      remark: row.remark?.trim(),
      status: Number(row.status ?? 1),
    },
  });
  postListCache.invalidate();
  return response;
};

export const add = submit;
export const update = submit;
