/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FLAGSMITH_ENVIRONMENT_KEY?: string;
  readonly VITE_FLAGSMITH_API_URL?: string;
  readonly VITE_FLAGSMITH_EXPERIMENT_URL?: string;
  readonly VITE_GITHUB_URL?: string;
  readonly VITE_ENABLE_VISITOR_TRIALS?: string;
}
