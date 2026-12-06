import PocketBase from 'pocketbase'

// PocketBase URL from env. Defaults to the user's server when env is empty.
// Never put superuser credentials here — auth always uses a normal user account.
export const pb = new PocketBase(
  import.meta.env.VITE_POCKETBASE_URL || 'https://db.haotian.my.id',
)
pb.autoCancellation(false)
