// 默认文字头像工具与共享组件 UserAvatar 及 4 处接入点专项单测
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { compileScript, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const read = file => fs.readFileSync(file, 'utf8');

const evaluateTs = (file, modules = {}, globals = {}) => {
  const code = ts.transpileModule(read(file), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(code, {
    exports: mod.exports,
    module: mod,
    require: name => {
      if (Object.hasOwn(modules, name)) return modules[name];
      throw new Error(`Unexpected dependency ${name} in ${file}`);
    },
    Array,
    Boolean,
    Error,
    Number,
    Object,
    Promise,
    RegExp,
    String,
    setTimeout,
    clearTimeout,
    ...globals,
  });
  return mod.exports;
};

const loadSfc = (file, extraDeps = {}) => {
  const source = read(file);
  const descriptor = parse(source, { filename: file }).descriptor;
  const { content } = compileScript(descriptor, { id: file });
  const code = ts
    .transpileModule(content, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
      },
      fileName: file,
    })
    .outputText.replace(/import\.meta\.env/g, '({ BASE_URL: "/" })');
  const deps = {
    vue,
    'vue-i18n': { useI18n: () => ({ t: k => k }) },
    '@element-plus/icons-vue': new Proxy({}, { get: (_, prop) => ({ name: String(prop) }) }),
    ...extraDeps,
  };
  const mod = { exports: {} };
  vm.runInNewContext(code, {
    exports: mod.exports,
    module: mod,
    require: name => {
      if (Object.hasOwn(deps, name)) return deps[name];
      throw new Error(`Unexpected dependency ${name} in ${file}`);
    },
    Array,
    Boolean,
    Error,
    Number,
    Object,
    Promise,
    RegExp,
    String,
    setTimeout,
    clearTimeout,
  });
  return {
    component: mod.exports.default,
    template: descriptor.template?.content ?? '',
    script: descriptor.scriptSetup?.content ?? '',
  };
};

const avatarUtil = evaluateTs('src/utils/avatar.ts');

test('avatar util: 中文/日韩宽字符双字自适应与紧凑模式', () => {
  // 常规模式（30px+）
  assert.equal(avatarUtil.extractAvatarInitials('张'), '张');
  assert.equal(avatarUtil.extractAvatarInitials('张三'), '张三');
  assert.equal(avatarUtil.extractAvatarInitials('王小明'), '小明');
  assert.equal(avatarUtil.extractAvatarInitials('欧阳娜娜'), '娜娜');
  assert.equal(avatarUtil.extractAvatarInitials('系统管理员'), '系统');
  assert.equal(avatarUtil.extractAvatarInitials('超级管理员'), '超级');

  // 紧凑模式（22px 侧栏）
  assert.equal(avatarUtil.extractAvatarInitials('张', { compact: true }), '张');
  assert.equal(avatarUtil.extractAvatarInitials('张三', { compact: true }), '张');
  assert.equal(avatarUtil.extractAvatarInitials('王小明', { compact: true }), '王');
  assert.equal(avatarUtil.extractAvatarInitials('欧阳娜娜', { compact: true }), '欧');
  assert.equal(avatarUtil.extractAvatarInitials('系统管理员', { compact: true }), '系');

  // 日韩假名 / 谚文
  assert.equal(avatarUtil.extractAvatarInitials('たなか'), 'なか');
  assert.equal(avatarUtil.extractAvatarInitials('たなか', { compact: true }), 'た');
  assert.equal(avatarUtil.extractAvatarInitials('김철수'), '철수');
  assert.equal(avatarUtil.extractAvatarInitials('김철수', { compact: true }), '김');

  // 宽窄混排优先提取宽字符
  assert.equal(avatarUtil.extractAvatarInitials('张Tom'), '张');
  assert.equal(avatarUtil.extractAvatarInitials('AI助手'), '助手');
  assert.equal(avatarUtil.extractAvatarInitials('AI助手', { compact: true }), '助');
  assert.equal(avatarUtil.isWideAvatarText('小明'), true);
  assert.equal(avatarUtil.isWideAvatarText('AL'), false);
});

test('avatar util: 英文/驼峰/分隔符/邮箱/括号备注/纯数字与回退优先级', () => {
  // 英文多词、分隔符与驼峰
  assert.equal(avatarUtil.extractAvatarInitials('John Doe'), 'JD');
  assert.equal(avatarUtil.extractAvatarInitials('john.doe'), 'JD');
  assert.equal(avatarUtil.extractAvatarInitials('alice_wang'), 'AW');
  assert.equal(avatarUtil.extractAvatarInitials('JohnDoe'), 'JD');
  assert.equal(avatarUtil.extractAvatarInitials('super_admin_01'), 'SA');
  assert.equal(avatarUtil.extractAvatarInitials('user_01'), 'US');
  assert.equal(avatarUtil.extractAvatarInitials('Alice'), 'AL');
  assert.equal(avatarUtil.extractAvatarInitials('admin'), 'AD');
  assert.equal(avatarUtil.extractAvatarInitials('ADMIN'), 'AD');
  assert.equal(avatarUtil.extractAvatarInitials('a'), 'A');
  assert.equal(avatarUtil.extractAvatarInitials('John Doe', { compact: true }), 'JD');
  assert.equal(avatarUtil.extractAvatarInitials('Alice', { compact: true }), 'AL');

  // 邮箱剥离域名与纯数字账号
  assert.equal(avatarUtil.extractAvatarInitials('alice.smith@example.com'), 'AS');
  assert.equal(avatarUtil.extractAvatarInitials('bob@example.com'), 'BO');
  assert.equal(avatarUtil.extractAvatarInitials('13800138000'), '13');

  // 尾部括号备注剥离与全括号解包
  assert.equal(avatarUtil.extractAvatarInitials('李四(Admin)'), '李四');
  assert.equal(avatarUtil.extractAvatarInitials('王小明（研发部）'), '小明');
  assert.equal(avatarUtil.extractAvatarInitials('John Doe [Ops]'), 'JD');
  assert.equal(avatarUtil.extractAvatarInitials('(测试)'), '测试');

  // 空白/符号无效输入与回退顺序：realName -> nickName -> name -> account -> ''
  assert.equal(avatarUtil.extractAvatarInitials('   '), '');
  assert.equal(avatarUtil.extractAvatarInitials('😀✨---'), '');
  assert.equal(
    avatarUtil.resolveAvatarText({
      realName: '王小明',
      nickName: '小王同学',
      account: 'wxm',
    }),
    '小明'
  );
  assert.equal(
    avatarUtil.resolveAvatarText({
      realName: '   ',
      nickName: '😀',
      name: '系统管理员',
      account: 'admin',
    }),
    '系统'
  );
  assert.equal(
    avatarUtil.resolveAvatarText({
      realName: '',
      nickName: '',
      account: 'alice.smith@example.com',
    }),
    'AS'
  );
  assert.equal(
    avatarUtil.resolveAvatarText({ realName: '', nickName: '', name: '---', account: '   ' }),
    ''
  );
  assert.equal(avatarUtil.resolveAvatarText('John Doe'), 'JD');
  assert.equal(avatarUtil.resolveAvatarText(null), '');
});

test('UserAvatar component: 尺寸紧凑联动、图片降级/恢复与文字排版类', async () => {
  const { component, template } = loadSfc('src/components/user-avatar/main.vue', {
    '@/utils/avatar': avatarUtil,
  });

  assert.match(template, /v-if="showImage"/);
  assert.match(template, /v-else-if="avatarText"/);
  assert.match(template, /<UserFilled \/>/);

  const props = vue.reactive({
    src: 'https://cdn.example.com/a.png',
    realName: '王小明',
    nickName: '小王',
    account: 'wxm',
    size: 'sm',
    loadError: false,
    compact: undefined,
    alt: '',
  });
  const errors = [];
  const scope = vue.effectScope();
  const state = scope.run(() =>
    component.setup(props, {
      emit: (evt, payload) => {
        if (evt === 'error') errors.push(payload);
      },
      expose() {},
    })
  );

  // 图片正常展示与双字宽字符类标志
  assert.equal(state.showImage.value, true);
  assert.equal(state.avatarText.value, '小明');
  assert.equal(state.isWideDouble.value, true);
  assert.equal(state.isWideSingle.value, false);
  assert.equal(state.isSingle.value, false);

  // 图片加载失败后自动降级为文字头像并派发 error
  state.handleImageError({ type: 'error' });
  assert.equal(errors.length, 1);
  assert.equal(state.showImage.value, false);

  // 变更 src 重置内部错误态
  props.src = 'https://cdn.example.com/b.png';
  await vue.nextTick();
  assert.equal(state.showImage.value, true);

  // 外部 loadError 控制及复位
  props.loadError = true;
  assert.equal(state.showImage.value, false);
  props.loadError = false;
  await vue.nextTick();
  assert.equal(state.showImage.value, true);

  // size="xs" 自动启用紧凑模式（宽字符收敛为 1 字）
  props.size = 'xs';
  assert.equal(state.avatarText.value, '王');
  assert.equal(state.isWideSingle.value, true);
  assert.equal(state.isSingle.value, true);
  assert.equal(state.isWideDouble.value, false);

  // 显式 compact=false 覆盖 xs 自动紧凑
  props.compact = false;
  assert.equal(state.avatarText.value, '小明');
  assert.equal(state.isWideDouble.value, true);

  // 全部名称无效时回退为空字符串，模板渲染 UserFilled 图标
  props.realName = '   ';
  props.nickName = '';
  props.account = '!!!';
  assert.equal(state.avatarText.value, '');

  scope.stop();
});

test('4 处接入点模板绑定与 user/info 实时预览 + lock 单次重签降级', async () => {
  // 1. user-actions.vue 模板契约
  const actionsTpl = parse(read('src/page/index/user-actions.vue')).descriptor.template?.content ?? '';
  assert.match(actionsTpl, /<user-avatar/);
  assert.match(actionsTpl, /:real-name="userInfo\?\.realName"/);
  assert.match(actionsTpl, /:nick-name="userInfo\?\.userName"/);
  assert.match(actionsTpl, /:account="userInfo\?\.account"/);
  assert.match(actionsTpl, /:size="placement === 'sidebar' \? 'xs' : 'sm'"/);
  assert.equal(actionsTpl.includes('brand-mark'), false);

  // 2. commerce/components/asset.vue 模板与清理验证
  const assetSrc = read('src/views/commerce/components/asset.vue');
  const assetTpl = parse(assetSrc).descriptor.template?.content ?? '';
  assert.equal((assetTpl.match(/<user-avatar/g) ?? []).length, 2);
  assert.equal(assetSrc.includes('ownerAvatar'), false);
  assert.equal(assetSrc.includes('.account-avatar'), false);

  // 3. user/info.vue 首屏使用 userStore，加载完表单后实时预览并清空真实姓名回退昵称
  const infoUserStore = vue.reactive({
    roles: ['admin'],
    sessionGeneration: 'g1',
    userInfo: { realName: '张三', userName: '小张', account: 'zhangsan' },
    async GetUserInfo() {},
    async LogOut() {},
  });
  const infoLoaded = loadSfc('src/views/user/info.vue', {
    dayjs: () => ({ format: () => '' }),
    pinia: {
      storeToRefs: () => ({
        language: vue.ref('zh-cn'),
        setting: vue.ref({ theme: 'light', colorPrimary: '#2563eb' }),
      }),
    },
    'vue-router': {
      onBeforeRouteLeave: () => {},
      useRouter: () => ({ replace: async () => {} }),
    },
    'element-plus': { ElForm: {} },
    '@/components/app-dialog/main.vue': { default: {} },
    '@/components/brand-mark/main.vue': { default: {} },
    '@/components/user-avatar/main.vue': { default: {} },
    '@/components/detail-section/main.vue': { default: {} },
    '@/components/email-code-form/main.vue': { default: {} },
    '@/components/field-value/main.vue': { default: {} },
    '@/components/inline-hint/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/utils/feedback': {
      confirmAction: async () => true,
      showErrorMessage() {},
      showInfoMessage() {},
      showSuccessMessage() {},
      showWarningMessage() {},
    },
    '@/composables/useEmailLoginConfig': {
      useEmailLoginConfig: () => ({
        enabled: vue.ref(false),
        loading: vue.ref(false),
        failed: vue.ref(false),
        load: async () => {},
      }),
    },
    '@/api/email': { getEmailBinding: async () => ({ data: { data: { email: '' } } }) },
    '@/api/resource/file': {
      resolveResourceLink: async v => v,
      resourceKey: () => null,
      uploadFile: async () => ({}),
    },
    '@/api/system/user': {
      getUserInfo: async () => ({ data: { data: {} } }),
      updatePassword: async () => ({}),
      updateUserInfo: async () => ({}),
    },
    '@/store/common': { useCommonStore: () => ({ setSetting() {}, setLanguage() {} }) },
    '@/store/user': { useUserStore: () => infoUserStore },
    '@/utils/session': {
      getAuthSession: () => ({ generation: 'g1' }),
      StaleSessionError: class extends Error {},
      subscribeAuthSession: () => () => {},
    },
    '@/utils/clipboard': { copyWithToast: async () => {} },
    '@/utils/theme': {
      applyTheme() {},
      normalizePrimaryColor: c => c || '#2563eb',
      primaryColorOptions: [],
      resolvePresetPreviewColor: () => '#2563eb',
    },
  });
  assert.match(infoLoaded.template, /<user-avatar/);
  assert.match(infoLoaded.template, /:real-name="avatarRealName"/);
  assert.match(infoLoaded.template, /:nick-name="avatarNickName"/);
  assert.match(infoLoaded.template, /:account="avatarAccount"/);
  assert.match(infoLoaded.template, /<brand-mark class="auth-preview__mark"/);

  const infoScope = vue.effectScope();
  const infoState = infoScope.run(() =>
    infoLoaded.component.setup({}, { emit() {}, expose() {} })
  );
  // 首屏 savedRecord 为空时直接使用 userStore.userInfo
  assert.equal(infoState.avatarRealName.value, '张三');
  assert.equal(infoState.avatarNickName.value, '小张');
  assert.equal(infoState.avatarAccount.value, 'zhangsan');

  await infoState.applyProfile({
    id: '1',
    tenantId: '000000',
    account: 'lisi',
    name: '系统管理员',
    realName: '王小明',
    avatar: '',
    phone: '',
    status: 1,
  });
  assert.equal(
    avatarUtil.resolveAvatarText({
      realName: infoState.avatarRealName.value,
      nickName: infoState.avatarNickName.value,
      account: infoState.avatarAccount.value,
    }),
    '小明'
  );
  // 表单清空真实姓名后实时回退为昵称
  infoState.profileForm.value.realName = '   ';
  assert.equal(
    avatarUtil.resolveAvatarText({
      realName: infoState.avatarRealName.value,
      nickName: infoState.avatarNickName.value,
      account: infoState.avatarAccount.value,
    }),
    '系统'
  );
  infoScope.stop();

  // 4. lock/index.vue 已上传头像、单次自动重签与二次 error 降级
  let refreshCalls = 0;
  const lockUserStore = vue.reactive({
    userInfo: {
      realName: '王小明',
      userName: '小明同学',
      account: 'wxm',
      avatar: 'https://oss.example.com/a.png?v=1',
    },
    rawAvatar: '/blade-resource/attach/content?key=k1',
    async refreshAvatarLink() {
      refreshCalls += 1;
      this.userInfo = { ...this.userInfo, avatar: 'https://oss.example.com/a.png?v=2' };
      return 'https://oss.example.com/a.png?v=2';
    },
    async LogOut() {},
  });
  const lockLoaded = loadSfc('src/page/lock/index.vue', {
    pinia: {
      storeToRefs: store => {
        if (store === lockUserStore) return vue.toRefs(lockUserStore);
        return { currentTag: vue.ref(null), lockPassword: vue.ref('1234') };
      },
    },
    'vue-router': { useRouter: () => ({ push: async () => {}, replace: async () => {} }) },
    '@/components/auth-layout/main.vue': { default: {} },
    '@/components/user-avatar/main.vue': { default: {} },
    '@/store/common': { useCommonStore: () => ({ clearLock() {} }) },
    '@/store/tags': { useTagsStore: () => ({}) },
    '@/store/user': { useUserStore: () => lockUserStore },
    '@/utils/feedback': {
      confirmAction: async () => false,
      showErrorMessage() {},
      showWarningMessage() {},
    },
    '@/utils/session': { getAuthSession: () => null, StaleSessionError: class extends Error {} },
  });
  assert.match(lockLoaded.template, /<user-avatar/);
  assert.match(lockLoaded.template, /:real-name="userInfo\?\.realName"/);
  assert.match(lockLoaded.template, /:nick-name="userInfo\?\.userName"/);
  assert.match(lockLoaded.template, /:account="userInfo\?\.account"/);
  assert.match(lockLoaded.template, /size="lg"/);

  const lockScope = vue.effectScope();
  const lockState = lockScope.run(() =>
    lockLoaded.component.setup({}, { emit() {}, expose() {} })
  );
  assert.equal(lockState.avatarUrl.value, 'https://oss.example.com/a.png?v=1');
  await lockState.handleAvatarError();
  assert.equal(refreshCalls, 1);
  assert.equal(lockState.avatarLoadError.value, false);
  assert.equal(lockState.avatarUrl.value, 'https://oss.example.com/a.png?v=2');

  await lockState.handleAvatarError();
  assert.equal(refreshCalls, 1);
  assert.equal(lockState.avatarLoadError.value, true);
  lockScope.stop();
});
