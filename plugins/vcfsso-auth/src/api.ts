import { createApiRef } from '@backstage/frontend-plugin-api';
import type { OpenIdConnectApi, ProfileInfoApi, BackstageIdentityApi, SessionApi } from '@backstage/frontend-plugin-api';

export type VcfSsoAuthApi = OpenIdConnectApi &
  ProfileInfoApi &
  BackstageIdentityApi &
  SessionApi;

export const vcfSsoAuthApiRef = createApiRef<VcfSsoAuthApi>().with({
  id: 'auth.vcfsso',
});
