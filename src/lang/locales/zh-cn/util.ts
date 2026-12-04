export default {
  utilPages: {
    test: {
      title: '测试页',
    },
    tags: {
      title: '标签',
      openPage: '打开一个页面',
      closeOpenedPage: '关闭打开的页面',
      closeCurrentTag: '关闭本标签',
    },
    logs: {
      hint: '请打开浏览器控制台，然后点击下面的按钮',
      triggerError: '触发一个错误',
    },
    store: {
      title: '存储',
      persistentCrud: '基本读写删(持久化存储)',
      sessionSetup: '设置session(session存储)',
      getAllTitle: '获取所有可以获得的数据',
      getAllPersistent: 'getAll(持久化存储)',
      getAllSession: 'getAll(session存储)',
      delAllPersistent: 'delAll(持久化存储)',
      delAllSession: 'delAll(session存储)',
      setMessage: '设置数据 {name} = {value}',
      getMessage: '获取数据 {name} = {content}',
      delMessage: '删除数据 {name}',
      printedToConsole: '结果已经打印到控制台',
      clearedAll: '清除全部数据完成',
    },
    permission: {
      showActions: '显示操作按钮',
      shown: '已显示',
      hidden: '已隐藏',
      title: '权限控制示例',
      name: '姓名',
      age: '年龄',
      sampleName1: '张三',
      sampleName2: '李四',
      noCreateHint: '本示例不创建业务数据',
      noDeleteHint: '本示例不会删除“{name}”或修改任何业务数据',
    },
    form: {
      title: '表单示例',
      username: '用户名',
      usernamePlaceholder: '请输入用户名',
      password: '密码',
      passwordPlaceholder: '请输入密码',
      confirmPassword: '再次输入密码',
      confirmPasswordPlaceholder: '请再次输入密码',
      passwordMismatch: '两次输入的密码不一致',
      date: '申请日期',
      datePlaceholder: '请选择申请日期',
      signature: '个性签名',
      signaturePlaceholder: '请输入个性签名',
      validate: '验证',
      validateSuccess: '表单验证通过',
    },
    table: {
      title: '表格示例',
      username: '用户名',
      name: '姓名',
      date: '申请日期',
      signature: '个性签名',
      rows: {
        r1: {
          name: '张三',
          signature: '专注于系统配置与日常维护。',
        },
        r2: {
          name: '李四',
          signature: '负责基础数据核对与问题跟进。',
        },
        r3: {
          name: '王五',
          signature: '这是一条用于验证表格长文本溢出提示与稳定列宽的示例签名。',
        },
        r4: {
          name: '赵六',
          signature: '关注权限配置和访问边界。',
        },
        r5: {
          name: '钱七',
          signature: '维护开发工具与数据源。',
        },
        r6: {
          name: '孙八',
          signature: '整理业务报表和异常记录。',
        },
        r7: {
          name: '周九',
          signature: '验证移动端表格和分页布局。',
        },
      },
    },
    data: {
      title: '平台能力矩阵',
      subtitle: '按使用场景查看当前前端能力及适用边界。',
      tableAriaLabel: '能力列表',
      summaryAriaLabel: '分组摘要',
      colName: '能力名称',
      colScope: '适用范围',
      colStatus: '状态',
      purposeLabel: '定位',
      availableLabel: '可用能力',
      plannedLabel: '规划能力',
      restrictedLabel: '受限能力',
      itemCount: '{count} 项',
      groups: {
        basic: '基础能力',
        collaboration: '协作能力',
        governance: '治理能力',
      },
      statuses: {
        available: '可用',
        planned: '规划',
        restricted: '受限',
      },
      summaries: {
        basic: {
          title: '基础能力',
          purpose: '支撑菜单导航、页面布局和通用交互。',
          note: '示例仅展示本地数据，不会发起业务写请求。',
        },
        collaboration: {
          title: '协作能力',
          purpose: '覆盖国际化、资源流转和跨角色协作场景。',
          note: '文件能力需由现有后端资源服务与账号权限共同提供。',
        },
        governance: {
          title: '治理能力',
          purpose: '呈现权限、租户和安全边界的当前状态。',
          note: '前端权限只控制交互入口，服务端仍是最终安全边界。',
        },
      },
      items: {
        dynamicMenu: {
          name: '动态菜单与路由',
          scope: '服务端菜单、站内页面、外链与标签页导航',
        },
        responsiveWorkspace: {
          name: '响应式工作区',
          scope: '桌面、平板和移动端管理页面',
        },
        offlineCache: {
          name: '离线业务缓存',
          scope: '需要跨会话保存业务数据的页面',
        },
        i18nTitle: {
          name: '国际化标题',
          scope: '菜单、标签页和浏览器标题联动',
        },
        fileTransfer: {
          name: '文件上传与下载',
          scope: '使用现有认证与资源服务的业务流程',
        },
        realtimeCollab: {
          name: '实时协同编辑',
          scope: '多人同时编辑同一业务记录',
        },
        buttonPerm: {
          name: '按钮权限',
          scope: '菜单按钮显示与服务端最终授权',
        },
        tenantIsolation: {
          name: '租户隔离',
          scope: '由后端租户上下文控制的数据访问',
        },
        clientAudit: {
          name: '客户端安全审计',
          scope: '浏览器侧完整操作留痕与集中分析',
        },
      },
    },
  },
};
