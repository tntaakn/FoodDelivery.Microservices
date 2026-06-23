/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_KIND?: 'system' | 'customer' | 'restaurant' | 'shipper';
  readonly VITE_GATEWAY_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
