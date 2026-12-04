<template>
  <app-dialog
    v-model="accountBox"
    :title="$t('login.thirdRegisterDialogTitle')"
    size="sm"
    :submitting="loading"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    :show-close="false"
  >
    <el-form :model="form" ref="form" label-width="auto">
      <el-form-item :label="$t('login.thirdRegisterTenantLabel')">
        <el-input
          v-model="form.tenantId"
          :placeholder="$t('login.thirdRegisterTenantPlaceholder')"
        ></el-input>
      </el-form-item>
      <el-form-item :label="$t('login.thirdRegisterNameLabel')">
        <el-input
          v-model="form.name"
          :placeholder="$t('login.thirdRegisterNamePlaceholder')"
        ></el-input>
      </el-form-item>
      <el-form-item :label="$t('login.thirdRegisterAccount')">
        <el-input
          v-model="form.account"
          :placeholder="$t('login.thirdRegisterAccountPlaceholder')"
        ></el-input>
      </el-form-item>
      <el-form-item :label="$t('login.thirdRegisterPassword')">
        <el-input
          v-model="form.password"
          :placeholder="$t('login.thirdRegisterPasswordPlaceholder')"
        ></el-input>
      </el-form-item>
      <el-form-item :label="$t('login.thirdRegisterPasswordConfirm')">
        <el-input
          v-model="form.password2"
          :placeholder="$t('login.thirdRegisterPasswordConfirmPlaceholder')"
        ></el-input>
      </el-form-item>
    </el-form>
    <template #footer>
      <span class="dialog-footer">
        <el-button type="primary" :loading="loading" @click="handleRegister">
          {{ $t('login.thirdRegisterConfirmSubmit') }}
        </el-button>
      </span>
    </template>
  </app-dialog>
</template>

<script>
import { mapActions, mapState } from 'pinia';
import { validateNull } from '@/utils/validate';
import { registerGuest } from '@/api/user';
import { useUserStore } from '@/store/user';
import AppDialog from '@/components/app-dialog/main.vue';

export default {
  name: 'thirdRegister',
  components: { AppDialog },
  data() {
    return {
      form: {
        tenantId: '',
        name: '',
        account: '',
        password: '',
        password2: '',
      },
      loading: false,
      accountBox: false,
    };
  },
  computed: {
    ...mapState(useUserStore, {
      userInfo: store => store.userInfo || {},
    }),
  },
  created() {},
  mounted() {
    // 若未登录则弹出框进行绑定
    if (validateNull(this.userInfo.userId) || this.userInfo.userId < 0) {
      this.form.name = this.userInfo.account;
      this.form.account = this.userInfo.account;
      this.accountBox = true;
    }
  },
  methods: {
    ...mapActions(useUserStore, ['LogOut']),
    handleRegister() {
      if (this.form.tenantId === '') {
        this.$message.warning(this.$t('login.thirdRegisterTenantRequired'));
        return;
      }
      if (this.form.account === '') {
        this.$message.warning(this.$t('login.thirdRegisterAccountRequired'));
        return;
      }
      if (this.form.password === '' || this.form.password2 === '') {
        this.$message.warning(this.$t('login.thirdRegisterPasswordRequired'));
        return;
      }
      if (this.form.password !== this.form.password2) {
        this.$message.warning(this.$t('login.thirdRegisterMismatch'));
        return;
      }
      this.loading = true;
      registerGuest(this.form, this.userInfo.oauthId).then(
        res => {
          this.loading = false;
          const data = res.data;
          if (data.success) {
            this.accountBox = false;
            this.$alert(
              this.$t('login.thirdRegisterSubmittedMsg'),
              this.$t('login.thirdRegisterSubmittedTitle')
            ).then(() => {
              this.LogOut().then(() => {
                this.$router.push({ path: '/login' });
              });
            });
          } else {
            this.$message.error(data.msg || this.$t('login.thirdRegisterSubmitFailed'));
          }
        },
        error => {
          window.console.log(error);
          this.loading = false;
        }
      );
    },
  },
};
</script>
