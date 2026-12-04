export default {
  utilPages: {
    test: {
      title: 'Test Page',
    },
    tags: {
      title: 'Tags',
      openPage: 'Open a Page',
      closeOpenedPage: 'Close Opened Page',
      closeCurrentTag: 'Close Current Tag',
    },
    logs: {
      hint: 'Open the browser console and click the button below',
      triggerError: 'Trigger an Error',
    },
    store: {
      title: 'Storage',
      persistentCrud: 'Basic Read/Write/Delete (Persistent Storage)',
      sessionSetup: 'Set Session (Session Storage)',
      getAllTitle: 'Retrieve All Available Data',
      getAllPersistent: 'getAll (Persistent)',
      getAllSession: 'getAll (Session)',
      delAllPersistent: 'delAll (Persistent)',
      delAllSession: 'delAll (Session)',
      setMessage: 'Set {name} = {value}',
      getMessage: 'Get {name} = {content}',
      delMessage: 'Deleted {name}',
      printedToConsole: 'Results printed to console',
      clearedAll: 'All data cleared',
    },
    permission: {
      showActions: 'Show Action Buttons',
      shown: 'Shown',
      hidden: 'Hidden',
      title: 'Permission Control Demo',
      name: 'Name',
      age: 'Age',
      sampleName1: 'Alice Zhang',
      sampleName2: 'Bob Li',
      noCreateHint: 'This demo does not create business data',
      noDeleteHint: 'This demo will not delete "{name}" or modify any business data',
    },
    form: {
      title: 'Form Demo',
      username: 'Username',
      usernamePlaceholder: 'Please enter username',
      password: 'Password',
      passwordPlaceholder: 'Please enter password',
      confirmPassword: 'Confirm Password',
      confirmPasswordPlaceholder: 'Please enter password again',
      passwordMismatch: 'The two passwords do not match',
      date: 'Application Date',
      datePlaceholder: 'Please select application date',
      signature: 'Signature',
      signaturePlaceholder: 'Please enter signature',
      validate: 'Validate',
      validateSuccess: 'Form validation passed',
    },
    table: {
      title: 'Table Demo',
      username: 'Username',
      name: 'Name',
      date: 'Application Date',
      signature: 'Signature',
      rows: {
        r1: {
          name: 'Alice Zhang',
          signature: 'Focused on system configuration and routine maintenance.',
        },
        r2: {
          name: 'Bob Li',
          signature: 'Responsible for master data verification and issue follow-up.',
        },
        r3: {
          name: 'Charlie Wang',
          signature:
            'A sample signature used to verify long-text overflow tooltips and stable column widths.',
        },
        r4: {
          name: 'Diana Zhao',
          signature: 'Focused on permission configuration and access boundaries.',
        },
        r5: {
          name: 'Evan Qian',
          signature: 'Maintains developer tools and data sources.',
        },
        r6: {
          name: 'Fiona Sun',
          signature: 'Organizes business reports and exception records.',
        },
        r7: {
          name: 'George Zhou',
          signature: 'Verifies mobile table and pagination layouts.',
        },
      },
    },
    data: {
      title: 'Platform Capability Matrix',
      subtitle: 'Browse current frontend capabilities and boundaries by scenario.',
      tableAriaLabel: 'Capability list',
      summaryAriaLabel: 'Group summary',
      colName: 'Capability',
      colScope: 'Applicable Scope',
      colStatus: 'Status',
      purposeLabel: 'Purpose',
      availableLabel: 'Available',
      plannedLabel: 'Planned',
      restrictedLabel: 'Restricted',
      itemCount: '{count} items',
      groups: {
        basic: 'Core Capabilities',
        collaboration: 'Collaboration',
        governance: 'Governance',
      },
      statuses: {
        available: 'Available',
        planned: 'Planned',
        restricted: 'Restricted',
      },
      summaries: {
        basic: {
          title: 'Core Capabilities',
          purpose: 'Supports menu navigation, page layouts, and common interactions.',
          note: 'This demo displays local data only and does not send write requests.',
        },
        collaboration: {
          title: 'Collaboration',
          purpose: 'Covers localization, resource transfer, and cross-role workflows.',
          note: 'File capabilities require existing backend resource services and account permissions.',
        },
        governance: {
          title: 'Governance',
          purpose: 'Presents the current state of permissions, tenants, and security boundaries.',
          note: 'Frontend permissions only control UI entry points; the server remains the final security boundary.',
        },
      },
      items: {
        dynamicMenu: {
          name: 'Dynamic Menus & Routes',
          scope: 'Server-driven menus, internal pages, external links, and tab navigation',
        },
        responsiveWorkspace: {
          name: 'Responsive Workspace',
          scope: 'Desktop, tablet, and mobile administration pages',
        },
        offlineCache: {
          name: 'Offline Business Cache',
          scope: 'Pages requiring cross-session business data persistence',
        },
        i18nTitle: {
          name: 'Localized Titles',
          scope: 'Synchronized menu, tab, and browser document titles',
        },
        fileTransfer: {
          name: 'File Upload & Download',
          scope: 'Workflows using existing authentication and resource services',
        },
        realtimeCollab: {
          name: 'Real-time Co-editing',
          scope: 'Multiple users editing the same business record simultaneously',
        },
        buttonPerm: {
          name: 'Button Permissions',
          scope: 'Menu button visibility and server-side final authorization',
        },
        tenantIsolation: {
          name: 'Tenant Isolation',
          scope: 'Data access controlled by backend tenant context',
        },
        clientAudit: {
          name: 'Client Security Audit',
          scope: 'Full browser-side action tracing and centralized analysis',
        },
      },
    },
  },
};
