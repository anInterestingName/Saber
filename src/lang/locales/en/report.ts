export default {
  report: {
    title: 'Department Monthly Reports',
    description:
      'Design and preview tenant monthly department user HTML report templates with sync state recovery.',
    reportName: 'Report Name',
    reportNamePlaceholder: 'Enter report name',
    stateReady: 'Ready',
    stateSyncPending: 'Sync Pending',
    stateDeletePending: 'Delete Pending',
    sessionRemaining: 'Session valid until {time} ({countdown} left); reopen designer if expired.',
    sessionRemainingTag: 'Session {countdown}',
    sessionExpiredTag: 'Session Expired',
    sessionExpired: 'Design session has expired. Please close and reopen the designer.',
    previewDraft: 'Preview Draft',
    draftPreviewTitle: 'Local Draft Preview (Sample Data)',
    draftPreviewHint:
      'Sandboxed layout preview using sample department rows. Actual statistics come from server preview after saving.',
    createReport: 'Add Monthly Report',
    name: 'Name',
    revision: 'Revision',
    operationState: 'Sync Status',
    preview: 'Preview',
    design: 'Edit Template',
    recoverSave: 'Verify & Save',
    retryDelete: 'Retry Delete',
    designEntity: 'Report Template',
    htmlRuleHint:
      'Only basic attribute-free HTML text and tables are supported. Fixed fields: title, month; each rows supports deptName, totalUsers, newUsers, activeUsers. Scripts, external resources, and SQL are prohibited.',
    sessionValidUntil:
      'Session valid until {time}; reopen the designer if your login token refreshes or expires.',
    pendingSaveHint:
      'Previous save is pending confirmation; retrying will reuse the original content. If the session expires, close and recover from the list.',
    nameRequired: 'Please enter a report name',
    htmlTemplate: 'Report Template (HTML)',
    contentRequired: 'Please enter the report template content',
    previewDialogTitle: 'Department Monthly Report Preview',
    month: 'Month',
    refreshPreview: 'Refresh Preview',
    previewScopeHint:
      'Counts visible users created before month-end; active count reflects their current status. Limited to 5,000 visible users and constrained by tenant and current data scope.',
    previewFrameTitle: 'Department Monthly Report Preview',
    selectMonthHint: 'Please select a month to load the preview',
    defaultName: 'Department Monthly Report',
    saveSuccess: 'Report saved',
    deleteConfirm:
      'Delete this report and its remote template? If deletion fails, the status is kept for retry.',
    deleteConfirmTitle: 'Confirm Delete',
    deleteSuccess: 'Report deleted',
    sample: {
      dept: 'Department',
      totalUsers: 'Users Before Month-End',
      newUsers: 'New This Month',
      activeUsers: 'Currently Active',
    },
  },
};
