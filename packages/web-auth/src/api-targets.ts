/** A build uses one origin for account cookies, access tokens, school requests and files. */
export function configuredApi(configured: string, storage: () => Pick<Storage, 'removeItem'> | undefined) {
  try {
    const preferences = storage()
    preferences?.removeItem('edaya:api-target')
    preferences?.removeItem('edaya:production-invitation-backend')
  }
  catch {
    // Blocked storage never affects the API origin.
  }
  return configured.trim().replace(/\/+$/, '')
}
