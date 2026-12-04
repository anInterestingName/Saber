import { pinia } from '@/store';
import { useUserStore } from '@/store/user';

// 历史布局仅保留启动/停止入口，刷新任务和expires_in调度统一由会话Store维护。
export default {
  created() {
    useUserStore(pinia).StartSessionMaintenance();
  },
  unmounted() {
    useUserStore(pinia).StopSessionMaintenance();
  },
};
