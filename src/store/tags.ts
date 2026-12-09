import { defineStore } from 'pinia';
import type { LocationQueryRaw, RouteParamsRaw } from 'vue-router';
import website from '@/config/website';
import type { MenuMeta } from '@/types/menu';
import { getStore, removeStore, setStore } from '@/utils/store';

export interface TagItem {
  name?: string;
  componentName?: string;
  path: string;
  fullPath: string;
  params?: RouteParamsRaw;
  query?: LocationQueryRaw;
  meta?: MenuMeta;
}

interface TagInput extends Omit<TagItem, 'name'> {
  name?: string | ((query?: LocationQueryRaw) => string);
}

const normalizeKeepAliveName = (tag: TagItem): string => {
  const componentName = tag.componentName?.trim();
  if (componentName && !componentName.includes('/') && !componentName.includes('?')) {
    return componentName;
  }
  const rawName = tag.name?.split(',')[0]?.trim();
  if (rawName && !rawName.includes('/') && !rawName.includes('?')) {
    return rawName;
  }
  return '';
};

const isTagItem = (
  value: object | string | number | boolean | null | undefined
): value is TagItem => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return (
    typeof Reflect.get(value, 'path') === 'string' &&
    typeof Reflect.get(value, 'fullPath') === 'string'
  );
};

const getStoredTagList = () => {
  const value = getStore({ name: 'tagList' });
  return Array.isArray(value) ? value.filter(isTagItem) : [];
};

const storedTag = getStore({ name: 'tag' });

export const useTagsStore = defineStore('tags', {
  state: () => ({
    homeTag: {
      ...website.firstPage,
      fullPath: website.firstPage.path,
    } as TagItem,
    currentTag: isTagItem(storedTag) ? storedTag : null,
    tagList: getStoredTagList(),
  }),
  getters: {
    keepAliveNames: state => {
      const names: string[] = [];
      const seen = new Set<string>();
      for (const tag of state.tagList) {
        if (!tag.meta?.keepAlive) continue;
        const name = normalizeKeepAliveName(tag);
        if (name && !seen.has(name)) {
          seen.add(name);
          names.push(name);
        }
      }
      return names;
    },
  },
  actions: {
    addTag(input: TagInput, options: { persist?: boolean } = {}) {
      const persist = options.persist !== false;
      const resolvedName = typeof input.name === 'function' ? input.name(input.query) : input.name;
      const tag: TagItem = {
        ...input,
        name: resolvedName === undefined ? undefined : String(resolvedName),
      };
      this.currentTag = tag;
      if (!persist) {
        return;
      }
      setStore({ name: 'tag', content: tag });
      if (tag.path === '/commerce/settings') {
        const existingIndex = this.tagList.findIndex(item => item.path === '/commerce/settings');
        if (existingIndex !== -1) {
          const updated: TagItem = {
            ...this.tagList[existingIndex],
            ...tag,
          };
          this.tagList[existingIndex] = updated;
          this.currentTag = updated;
          setStore({ name: 'tag', content: updated });
          setStore({ name: 'tagList', content: this.tagList });
          return;
        }
      }
      if (this.tagList.some(item => item.fullPath === tag.fullPath)) return;
      this.tagList.push(tag);
      setStore({ name: 'tagList', content: this.tagList });
    },
    deleteTag(tag: TagItem) {
      this.tagList = this.tagList.filter(item => item.fullPath !== tag.fullPath);
      setStore({ name: 'tagList', content: this.tagList });
    },
    clearTags(tagList: TagItem[] = []) {
      this.tagList = tagList;
      if (tagList.length > 0) {
        setStore({ name: 'tagList', content: tagList });
      } else {
        removeStore({ name: 'tagList' });
      }
    },
    clearCurrentTag() {
      this.currentTag = null;
      removeStore({ name: 'tag' });
    },
    resetTags() {
      this.clearTags();
      this.clearCurrentTag();
    },
    deleteOtherTags(targetFullPath?: string) {
      const pivotPath = targetFullPath ?? this.currentTag?.fullPath;
      if (!pivotPath) return;
      this.tagList = this.tagList.filter(tag =>
        [pivotPath, website.firstPage.path].includes(tag.fullPath)
      );
      setStore({ name: 'tagList', content: this.tagList });
    },
    deleteLeftTags(targetFullPath?: string) {
      const pivotPath = targetFullPath ?? this.currentTag?.fullPath;
      if (!pivotPath) return;
      const pivotIndex = this.tagList.findIndex(tag => tag.fullPath === pivotPath);
      if (pivotIndex <= 0) return;
      this.tagList = this.tagList.filter(
        (tag, index) => index >= pivotIndex || tag.fullPath === website.firstPage.path
      );
      setStore({ name: 'tagList', content: this.tagList });
    },
    deleteRightTags(targetFullPath?: string) {
      const pivotPath = targetFullPath ?? this.currentTag?.fullPath;
      if (!pivotPath) return;
      const pivotIndex = this.tagList.findIndex(tag => tag.fullPath === pivotPath);
      if (pivotIndex === -1 || pivotIndex >= this.tagList.length - 1) return;
      this.tagList = this.tagList.filter(
        (tag, index) => index <= pivotIndex || tag.fullPath === website.firstPage.path
      );
      setStore({ name: 'tagList', content: this.tagList });
    },
  },
});
