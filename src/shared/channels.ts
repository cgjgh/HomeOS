// Pure string constants ONLY — zero runtime imports so sandboxed preloads
// can bundle this file cleanly without external dependencies.
export const IPC_CHANNELS = {
  APP_GET_INFO: 'app:get-info',
  APP_RELOAD: 'app:reload',
  APP_FORCE_RELOAD: 'app:force-reload',
  APP_RELAUNCH: 'app:relaunch',
  APP_QUIT: 'app:quit',
  APP_TOGGLE_FULLSCREEN: 'app:toggle-fullscreen',
  APP_GET_FULLSCREEN: 'app:get-fullscreen',
  APP_FULLSCREEN_CHANGED: 'app:fullscreen-changed',
  SETTINGS_LOAD: 'settings:load',
  SETTINGS_UPDATE: 'settings:update',
  SETTINGS_RESET: 'settings:reset',
  SERVICES_LOAD: 'services:load',
  SERVICES_SAVE: 'services:save',
  SERVICES_VALIDATE_YAML: 'services:validate-yaml',
  SERVICES_RESET: 'services:reset',
  VIEWS_SHOW: 'views:show',
  VIEWS_HIDE: 'views:hide',
  VIEWS_SET_BOUNDS: 'views:set-bounds',
  VIEWS_SET_OVERLAY_HIDDEN: 'views:set-overlay-hidden',
  VIEWS_NAVIGATE_ACTION: 'views:navigate-action',
  VIEWS_DESTROY: 'views:destroy',
  VIEWS_GET_STATE: 'views:get-state',
  VIEWS_GET_POOL_STATUS: 'views:get-pool-status',
  VIEWS_STATE_CHANGED: 'views:state-changed',
  TLS_LIST_TRUSTED: 'tls:list-trusted',
  TLS_TRUST_HOST: 'tls:trust-host',
  TLS_REVOKE_HOST: 'tls:revoke-host',
  KEYBOARD_SEND_KEY_TO_VIEW: 'keyboard:send-key-to-view',
  KEYBOARD_VIEW_FOCUS: 'keyboard:view-focus',
  KEYBOARD_VIEW_BLUR: 'keyboard:view-blur'
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]
