<template>
  <span v-if="text" @click="handleLock">{{ text }}</span>
  <i v-else class="icon-suoping" @click="handleLock"></i>
  <app-dialog v-model="box" :title="$t('layout.setLockTitle')" size="sm">
    <el-form :model="form" ref="form" label-width="auto">
      <el-form-item
        :label="$t('layout.setLockLabel')"
        prop="passwd"
        :rules="[{ required: true, message: $t('layout.setLockRequired') }]"
      >
        <el-input v-model="form.passwd" :placeholder="$t('layout.setLockPlaceholder')">
          <template #append>
            <el-button :aria-label="$t('layout.setLockConfirmAria')" @click="handleSetLock">
              <el-icon><Lock /></el-icon>
            </el-button>
          </template>
        </el-input>
      </el-form-item>
    </el-form>
  </app-dialog>
</template>

<script>
import { validateNull } from 'utils/validate';
import { mapActions, mapState } from 'pinia';
import { Lock } from '@element-plus/icons-vue';
import { useCommonStore } from '@/store/common';
import AppDialog from '@/components/app-dialog/main.vue';
export default {
  name: 'top-lock',
  components: { AppDialog, Lock },
  data() {
    return {
      box: false,
      form: {
        passwd: '',
      },
    };
  },
  created() {},
  mounted() {},
  computed: {
    ...mapState(useCommonStore, {
      lockPasswd: store => store.lockPassword,
    }),
  },
  props: {
    text: String,
  },
  methods: {
    ...mapActions(useCommonStore, ['setLockPassword', 'lock']),
    handleSetLock() {
      this.$refs['form'].validate(valid => {
        if (valid) {
          this.setLockPassword(this.form.passwd);
          this.handleLock();
        }
      });
    },
    handleLock() {
      if (validateNull(this.lockPasswd)) {
        this.box = true;
        return;
      }
      this.lock();
      setTimeout(() => {
        this.$router.push({ path: '/lock' });
      }, 100);
    },
  },
};
</script>

<style lang="scss" scoped></style>
