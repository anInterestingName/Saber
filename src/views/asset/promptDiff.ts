import type { PromptValue, PromptVariable, PromptVersion } from '@/api/ai/prompt';

export type DiffLineType = 'unchanged' | 'added' | 'removed';

export interface DiffLine {
  type: DiffLineType;
  text: string;
  baseLine?: number;
  targetLine?: number;
}

export interface TextDiffResult {
  changed: boolean;
  addedCount: number;
  removedCount: number;
  lines: DiffLine[];
}

export type VariableDiffStatus = 'added' | 'removed' | 'modified' | 'unchanged';

export interface VariableFieldChange {
  field: keyof PromptVariable;
  baseValue: string;
  targetValue: string;
}

export interface VariableDiffItem {
  name: string;
  status: VariableDiffStatus;
  base?: PromptVariable;
  target?: PromptVariable;
  changes: VariableFieldChange[];
}

export interface VariableDiffResult {
  changed: boolean;
  items: VariableDiffItem[];
}

export interface VersionDiffSummary {
  nameChanged: boolean;
  typeChanged: boolean;
  fixedInstruction: TextDiffResult;
  userTemplate: TextDiffResult;
  variables: VariableDiffResult;
  changedCount: number;
}

const MAX_LCS_CELLS = 160_000;

const splitLines = (text?: string | null): string[] => {
  if (!text) return [];
  return text.replace(/\r\n/g, '\n').split('\n');
};

/** 计算两段文本的行级结构化 Diff，自动裁剪前后相同行以控制计算复杂度。 */
export const computeLineDiff = (
  baseText?: string | null,
  targetText?: string | null
): TextDiffResult => {
  const baseNormalized = (baseText ?? '').replace(/\r\n/g, '\n');
  const targetNormalized = (targetText ?? '').replace(/\r\n/g, '\n');

  if (baseNormalized === targetNormalized) {
    const lines = splitLines(baseNormalized).map((text, index) => ({
      type: 'unchanged' as const,
      text,
      baseLine: index + 1,
      targetLine: index + 1,
    }));
    return { changed: false, addedCount: 0, removedCount: 0, lines };
  }

  const baseLines = splitLines(baseNormalized);
  const targetLines = splitLines(targetNormalized);

  let prefixLen = 0;
  while (
    prefixLen < baseLines.length &&
    prefixLen < targetLines.length &&
    baseLines[prefixLen] === targetLines[prefixLen]
  ) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  while (
    suffixLen < baseLines.length - prefixLen &&
    suffixLen < targetLines.length - prefixLen &&
    baseLines[baseLines.length - 1 - suffixLen] ===
      targetLines[targetLines.length - 1 - suffixLen]
  ) {
    suffixLen += 1;
  }

  const result: DiffLine[] = [];
  for (let i = 0; i < prefixLen; i += 1) {
    result.push({
      type: 'unchanged',
      text: baseLines[i],
      baseLine: i + 1,
      targetLine: i + 1,
    });
  }

  const midBase = baseLines.slice(prefixLen, baseLines.length - suffixLen);
  const midTarget = targetLines.slice(prefixLen, targetLines.length - suffixLen);

  let addedCount = 0;
  let removedCount = 0;

  if (midBase.length * midTarget.length > MAX_LCS_CELLS) {
    midBase.forEach((text, index) => {
      removedCount += 1;
      result.push({ type: 'removed', text, baseLine: prefixLen + index + 1 });
    });
    midTarget.forEach((text, index) => {
      addedCount += 1;
      result.push({ type: 'added', text, targetLine: prefixLen + index + 1 });
    });
  } else {
    const m = midBase.length;
    const n = midTarget.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i -= 1) {
      for (let j = n - 1; j >= 0; j -= 1) {
        dp[i][j] =
          midBase[i] === midTarget[j]
            ? dp[i + 1][j + 1] + 1
            : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midBase[i] === midTarget[j]) {
        result.push({
          type: 'unchanged',
          text: midBase[i],
          baseLine: prefixLen + i + 1,
          targetLine: prefixLen + j + 1,
        });
        i += 1;
        j += 1;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        removedCount += 1;
        result.push({
          type: 'removed',
          text: midBase[i],
          baseLine: prefixLen + i + 1,
        });
        i += 1;
      } else {
        addedCount += 1;
        result.push({
          type: 'added',
          text: midTarget[j],
          targetLine: prefixLen + j + 1,
        });
        j += 1;
      }
    }
    while (i < m) {
      removedCount += 1;
      result.push({ type: 'removed', text: midBase[i], baseLine: prefixLen + i + 1 });
      i += 1;
    }
    while (j < n) {
      addedCount += 1;
      result.push({ type: 'added', text: midTarget[j], targetLine: prefixLen + j + 1 });
      j += 1;
    }
  }

  const baseSuffixStart = baseLines.length - suffixLen;
  const targetSuffixStart = targetLines.length - suffixLen;
  for (let k = 0; k < suffixLen; k += 1) {
    result.push({
      type: 'unchanged',
      text: baseLines[baseSuffixStart + k],
      baseLine: baseSuffixStart + k + 1,
      targetLine: targetSuffixStart + k + 1,
    });
  }

  return {
    changed: addedCount > 0 || removedCount > 0,
    addedCount,
    removedCount,
    lines: result,
  };
};

const formatDiffPromptValue = (value: PromptValue | number | boolean | undefined): string => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
};

const isSameFieldValue = (
  a: PromptValue | number | boolean | undefined,
  b: PromptValue | number | boolean | undefined
) => (a ?? null) === (b ?? null);

/** 对比两个版本的变量定义列表，输出新增、移除、修改和未变更条目。 */
export const computeVariableDiffs = (
  baseVariables: PromptVariable[] = [],
  targetVariables: PromptVariable[] = []
): VariableDiffResult => {
  const baseMap = new Map(baseVariables.map(item => [item.name, item]));
  const targetMap = new Map(targetVariables.map(item => [item.name, item]));
  const orderedNames: string[] = [];
  const seen = new Set<string>();

  for (const item of targetVariables) {
    if (!seen.has(item.name)) {
      seen.add(item.name);
      orderedNames.push(item.name);
    }
  }
  for (const item of baseVariables) {
    if (!seen.has(item.name)) {
      seen.add(item.name);
      orderedNames.push(item.name);
    }
  }

  const trackedFields: Array<keyof PromptVariable> = [
    'displayName',
    'type',
    'required',
    'maxLength',
    'defaultValue',
    'exampleValue',
    'description',
  ];

  const items: VariableDiffItem[] = orderedNames.map(name => {
    const base = baseMap.get(name);
    const target = targetMap.get(name);
    if (!base && target) {
      return { name, status: 'added', target, changes: [] };
    }
    if (base && !target) {
      return { name, status: 'removed', base, changes: [] };
    }
    const changes: VariableFieldChange[] = [];
    for (const field of trackedFields) {
      const bVal = base![field];
      const tVal = target![field];
      if (!isSameFieldValue(bVal, tVal)) {
        changes.push({
          field,
          baseValue: formatDiffPromptValue(bVal),
          targetValue: formatDiffPromptValue(tVal),
        });
      }
    }
    return {
      name,
      status: changes.length > 0 ? 'modified' : 'unchanged',
      base,
      target,
      changes,
    };
  });

  const orderChanged =
    items.every(item => item.status === 'unchanged') &&
    (baseVariables.length !== targetVariables.length ||
      baseVariables.some((item, index) => item.name !== targetVariables[index]?.name));

  return {
    changed: items.some(item => item.status !== 'unchanged') || orderChanged,
    items,
  };
};

/** 汇总两个提示词版本间的完整结构化差异。 */
export const computeVersionDiff = (
  base: PromptVersion,
  target: PromptVersion
): VersionDiffSummary => {
  const nameChanged = (base.promptName ?? '') !== (target.promptName ?? '');
  const typeChanged = base.promptType !== target.promptType;
  const fixedInstruction = computeLineDiff(base.fixedInstruction, target.fixedInstruction);
  const userTemplate = computeLineDiff(base.userTemplate, target.userTemplate);
  const variables = computeVariableDiffs(base.variables ?? [], target.variables ?? []);

  const changedCount =
    Number(nameChanged) +
    Number(typeChanged) +
    Number(fixedInstruction.changed) +
    Number(userTemplate.changed) +
    Number(variables.changed);

  return {
    nameChanged,
    typeChanged,
    fixedInstruction,
    userTemplate,
    variables,
    changedCount,
  };
};
