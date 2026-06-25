/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_KIND?: 'system' | 'customer' | 'restaurant' | 'shipper';
  readonly VITE_GATEWAY_URL?: string;
  readonly VITE_KEYCLOAK_URL?: string;
  readonly VITE_KEYCLOAK_REALM?: string;
  readonly VITE_KEYCLOAK_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
