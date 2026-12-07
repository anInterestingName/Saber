import { h, type VNode } from 'vue';
import {
  ElButton,
  ElMessage,
  ElMessageBox,
  ElNotification,
  type ElMessageBoxOptions,
  type MessageHandler,
  type MessageOptions,
  type MessageOptionsWithType,
  type NotificationHandle,
  type NotificationOptions,
  type NotificationPosition,
} from 'element-plus';
import { t } from '@/lang';

export type FeedbackMessageType = 'error' | 'warning' | 'success' | 'info';

export type FeedbackMessageOptions = Partial<Omit<MessageOptions, 'message' | 'type'>>;

export type ConfirmActionType = 'warning' | 'info' | 'error' | 'success';

export interface ConfirmActionOptions {
  title: string;
  message: string;
  type?: ConfirmActionType;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  confirmButtonClass?: string;
  cancelButtonClass?: string;
  closeOnClickModal?: boolean;
  closeOnPressEscape?: boolean;
  distinguishCancelAndClose?: boolean;
  dangerouslyUseHTMLString?: boolean;
}

export interface ConflictReloadOptions {
  title?: string;
  message?: string;
  reloadLabel?: string;
  cancelLabel?: string;
  onReload?: () => void | Promise<void>;
}

export type NotifyActionType = 'success' | 'warning' | 'info' | 'error';

export type NotifyActionButtonType =
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'default';

export interface NotifyActionButton {
  label: string;
  type?: NotifyActionButtonType;
  plain?: boolean;
  link?: boolean;
  closeOnClick?: boolean;
  onClick: () => void | Promise<void>;
}

export interface NotifyActionOptions {
  key?: string;
  title: string;
  message: string;
  type?: NotifyActionType;
  duration?: number;
  position?: NotificationPosition;
  showClose?: boolean;
  actions?: NotifyActionButton[];
  onClose?: () => void;
}

interface MessageStubLike {
  (options?: MessageOptions): MessageHandler | undefined;
  error?: (options: MessageOptionsWithType) => MessageHandler | undefined;
  warning?: (options: MessageOptionsWithType) => MessageHandler | undefined;
  success?: (options: MessageOptionsWithType) => MessageHandler | undefined;
  info?: (options: MessageOptionsWithType) => MessageHandler | undefined;
}

type NotificationStubLike = (
  options?: Partial<NotificationOptions>
) => NotificationHandle | undefined;

const activeNotifications = new Map<string, NotificationHandle>();

const dispatchMessage = (
  type: FeedbackMessageType,
  message: string,
  defaults: FeedbackMessageOptions,
  options?: FeedbackMessageOptions
): MessageHandler | undefined => {
  const api: MessageStubLike | undefined = ElMessage;
  if (!api) return undefined;

  const typedOptions: MessageOptionsWithType = {
    ...defaults,
    ...options,
    message,
  };
  const typedFn = api[type];
  if (typeof typedFn === 'function') {
    return typedFn(typedOptions) ?? undefined;
  }
  if (typeof api === 'function') {
    return api({ ...typedOptions, type }) ?? undefined;
  }
  return undefined;
};

/** 展示错误提示（默认停留 5000ms 且可手动关闭）。 */
export const showErrorMessage = (
  message: string,
  options?: FeedbackMessageOptions
): MessageHandler | undefined =>
  dispatchMessage('error', message, { duration: 5000, showClose: true }, options);

/** 展示警告提示（默认停留 4000ms 且可手动关闭）。 */
export const showWarningMessage = (
  message: string,
  options?: FeedbackMessageOptions
): MessageHandler | undefined =>
  dispatchMessage('warning', message, { duration: 4000, showClose: true }, options);

/** 展示成功提示（默认停留 3000ms）。 */
export const showSuccessMessage = (
  message: string,
  options?: FeedbackMessageOptions
): MessageHandler | undefined => dispatchMessage('success', message, { duration: 3000 }, options);

/** 展示常规提示（默认停留 3000ms）。 */
export const showInfoMessage = (
  message: string,
  options?: FeedbackMessageOptions
): MessageHandler | undefined => dispatchMessage('info', message, { duration: 3000 }, options);

/** 统一动作确认弹窗：强制要求明确的 title 与 message，取消返回 false 而不抛出异常。 */
export const confirmAction = async (options: ConfirmActionOptions): Promise<boolean> => {
  const title = options?.title?.trim();
  const message = options?.message?.trim();
  if (!title || !message) {
    throw new Error('confirmAction requires non-empty title and message');
  }

  const confirmFn = ElMessageBox?.confirm;
  if (typeof confirmFn !== 'function') {
    return false;
  }

  const confirmButtonClass = [
    options.danger ? 'el-button--danger' : '',
    options.confirmButtonClass?.trim() || '',
  ]
    .filter(Boolean)
    .join(' ');

  const boxOptions: ElMessageBoxOptions = {
    type: options.type ?? 'warning',
    confirmButtonText: options.confirmText || t('common.confirm'),
    cancelButtonText: options.cancelText || t('common.cancel'),
    closeOnClickModal: options.closeOnClickModal,
    closeOnPressEscape: options.closeOnPressEscape,
    distinguishCancelAndClose: options.distinguishCancelAndClose,
    dangerouslyUseHTMLString: options.dangerouslyUseHTMLString,
  };
  if (confirmButtonClass) {
    boxOptions.confirmButtonClass = confirmButtonClass;
  }
  if (options.cancelButtonClass) {
    boxOptions.cancelButtonClass = options.cancelButtonClass;
  }

  try {
    const result = await confirmFn(message, title, boxOptions);
    if ((result as string | boolean | undefined) === false) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
};

/** 轻量开关/策略乐观锁冲突引导：确认后触发 onReload 重载最新状态。 */
export const notifyConflictReload = async (
  options: ConflictReloadOptions = {}
): Promise<boolean> => {
  const confirmed = await confirmAction({
    title: options.title || t('common.conflictTitle'),
    message: options.message || t('common.conflictMessage'),
    type: 'warning',
    confirmText: options.reloadLabel || t('common.reloadLatest'),
    cancelText: options.cancelLabel || t('common.cancel'),
  });
  if (confirmed && options.onReload) {
    await options.onReload();
  }
  return confirmed;
};

const renderNotificationMessage = (
  message: string,
  actions: NotifyActionButton[],
  getHandle: () => NotificationHandle | undefined
): VNode => {
  const children: VNode[] = [
    h(
      'div',
      {
        style: {
          color: 'var(--saber-text-secondary)',
          fontSize: 'var(--saber-font-size-sm)',
          lineHeight: 'var(--saber-line-height-normal)',
        },
      },
      message
    ),
  ];

  if (actions.length > 0) {
    const ButtonComponent = ElButton || 'button';
    children.push(
      h(
        'div',
        {
          style: {
            display: 'flex',
            flexWrap: 'wrap',
            gap: 'var(--saber-space-2)',
            marginTop: 'var(--saber-space-2)',
          },
        },
        actions.map(action =>
          h(
            ButtonComponent,
            {
              size: 'small',
              type: action.type ?? 'primary',
              link: action.link ?? true,
              plain: action.plain,
              onClick: async () => {
                await action.onClick();
                if (action.closeOnClick !== false) {
                  getHandle()?.close();
                }
              },
            },
            () => action.label
          )
        )
      )
    );
  }

  return h('div', children);
};

/** 带行动操作的右上角通知：支持按 key 去重、差异化停留与测试 stub 安全降级。 */
export const notifyAction = (options: NotifyActionOptions): NotificationHandle => {
  const key = options.key?.trim();
  const type = options.type ?? 'info';
  const duration = options.duration ?? 6000;
  const actions = options.actions ?? [];

  if (key) {
    const previous = activeNotifications.get(key);
    if (previous) {
      activeNotifications.delete(key);
      previous.close();
    }
  }

  const notifyFn: NotificationStubLike | undefined =
    typeof ElNotification === 'function' ? ElNotification : undefined;

  if (!notifyFn) {
    const fallbackText =
      options.title && options.message
        ? `${options.title}: ${options.message}`
        : options.message || options.title;
    const msgHandle = dispatchMessage(
      type,
      fallbackText,
      {
        duration,
        showClose: duration === 0 || type === 'error' || type === 'warning',
      },
      undefined
    );
    return {
      close: () => {
        msgHandle?.close?.();
      },
    };
  }

  let handle: NotificationHandle | undefined;
  const content =
    actions.length > 0
      ? renderNotificationMessage(options.message, actions, () => handle)
      : options.message;

  const rawHandle = notifyFn({
    title: options.title,
    message: content,
    type,
    duration,
    position: options.position,
    showClose: options.showClose ?? true,
    onClose: () => {
      if (key && handle && activeNotifications.get(key) === handle) {
        activeNotifications.delete(key);
      }
      options.onClose?.();
    },
  });

  handle = {
    close: () => {
      if (key && activeNotifications.get(key) === handle) {
        activeNotifications.delete(key);
      }
      rawHandle?.close?.();
    },
  };

  if (key) {
    activeNotifications.set(key, handle);
  }
  return handle;
};
