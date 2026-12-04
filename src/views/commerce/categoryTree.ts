import type { Category } from '@/api/commerce/catalog';

export interface CategoryTreeNode extends Category {
  depth: number;
  path: string;
  directProductCount: number;
  totalProductCount: number;
  descendantIds: string[];
  children: CategoryTreeNode[];
}

export interface CategoryTreeSelectOption {
  value: string;
  label: string;
  disabled: boolean;
  children?: CategoryTreeSelectOption[];
}

export interface CategoryTreeIndex {
  roots: CategoryTreeNode[];
  byId: Map<string, CategoryTreeNode>;
  pathMap: Map<string, string>;
}

const compareCategory = (a: Category, b: Category) => {
  if (a.sort !== b.sort) return a.sort - b.sort;
  return a.id.localeCompare(b.id);
};

export const buildCategoryTree = (records: Category[]): CategoryTreeIndex => {
  const byId = new Map<string, CategoryTreeNode>();
  const sorted = [...records].sort(compareCategory);
  for (const row of sorted) {
    byId.set(row.id, {
      ...row,
      depth: 0,
      path: row.name,
      directProductCount: row.product_count ?? 0,
      totalProductCount: row.product_count ?? 0,
      descendantIds: [row.id],
      children: [],
    });
  }

  const roots: CategoryTreeNode[] = [];
  for (const row of sorted) {
    const node = byId.get(row.id);
    if (!node) continue;
    if (row.parent_id && row.parent_id !== row.id && byId.has(row.parent_id)) {
      byId.get(row.parent_id)?.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const pathMap = new Map<string, string>();
  const walk = (node: CategoryTreeNode, parents: string[], depth: number, visited: Set<string>) => {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    const segments = [...parents, node.name];
    node.depth = depth;
    node.path = segments.join(' / ');
    pathMap.set(node.id, node.path);

    let totalProducts = node.directProductCount;
    const descendants = [node.id];
    for (const child of node.children) {
      walk(child, segments, depth + 1, visited);
      totalProducts += child.totalProductCount;
      descendants.push(...child.descendantIds);
    }
    node.totalProductCount = totalProducts;
    node.descendantIds = descendants;
  };

  const visited = new Set<string>();
  for (const root of roots) {
    walk(root, [], 0, visited);
  }

  return { roots, byId, pathMap };
};

export const collectCategorySubtreeIds = (records: Category[], targetId: string): Set<string> => {
  if (!targetId) return new Set();
  const { byId } = buildCategoryTree(records);
  return new Set(byId.get(targetId)?.descendantIds ?? [targetId]);
};

export const toCategorySelectOptions = (
  nodes: CategoryTreeNode[],
  disabledIds: Set<string> = new Set()
): CategoryTreeSelectOption[] =>
  nodes.map(node => ({
    value: node.id,
    label: node.name,
    disabled: disabledIds.has(node.id),
    children: node.children.length ? toCategorySelectOptions(node.children, disabledIds) : undefined,
  }));

export const filterCategoryTree = (
  nodes: CategoryTreeNode[],
  keyword: string,
  status = 0
): CategoryTreeNode[] => {
  const kw = keyword.trim().toLowerCase();
  if (!kw && !status) return nodes;

  const filterNodes = (items: CategoryTreeNode[]): CategoryTreeNode[] => {
    const matched: CategoryTreeNode[] = [];
    for (const node of items) {
      const children = filterNodes(node.children);
      const matchKeyword =
        !kw || node.name.toLowerCase().includes(kw) || node.path.toLowerCase().includes(kw);
      const matchStatus = !status || node.status === status;
      if ((matchKeyword && matchStatus) || children.length > 0) {
        matched.push({ ...node, children });
      }
    }
    return matched;
  };

  return filterNodes(nodes);
};
