#!/usr/bin/env node
/**
 * Static safety checks for admin invitations.
 *
 * This verifies the admin invite flow is separated from tenant invitations:
 * - admin invite redirects to a dedicated admin auth callback
 * - admin invite tags the auth account as admin, not tenant
 * - admin callback routes to an admin reset page
 * - admin reset page does not enforce tenant role
 * - admin landlord users route exposes revoke/delete semantics separately
 * - tenant invite flow still uses tenant metadata and tenant callback
 */

const fs = require('fs')
const path = require('path')

const ROOT = process.cwd()

function read(relativePath) {
    const absolutePath = path.join(ROOT, relativePath)
    if (!fs.existsSync(absolutePath)) {
        throw new Error(`Missing required file: ${relativePath}`)
    }
    return fs.readFileSync(absolutePath, 'utf8')
}

function assertContains(content, pattern, label) {
    const ok = pattern instanceof RegExp ? pattern.test(content) : content.includes(pattern)
    if (!ok) throw new Error(label)
}

function assertNotContains(content, pattern, label) {
    const ok = pattern instanceof RegExp ? pattern.test(content) : content.includes(pattern)
    if (ok) throw new Error(label)
}

function main() {
    const adminInvite = read('app/api/admin/landlords/[id]/users/route.ts')
    assertContains(adminInvite, 'auth/admin-callback?next=/auth/admin-reset', 'Admin invite must redirect to the dedicated admin callback')
    assertContains(adminInvite, "data: { role: 'admin', landlord_id: id }", 'Admin invite must tag the auth user as admin for the landlord')
    assertNotContains(adminInvite, "redirectTo: `${baseUrl}/dashboard`", 'Admin invite must not bypass the auth callback')

    const adminCallback = read('app/auth/admin-callback/route.ts')
    assertContains(adminCallback, "/auth/admin-reset", 'Admin callback must land on the admin reset page')
    assertContains(adminCallback, 'verifyOtp', 'Admin callback must verify invite tokens')
    assertContains(adminCallback, 'exchangeCodeForSession', 'Admin callback must support code-based auth links')

    const adminReset = read('app/auth/admin-reset/page.tsx')
    assertContains(adminReset, "/dashboard", 'Admin reset page must send users to the admin dashboard after password setup')
    assertNotContains(adminReset, "user_metadata?.role === 'tenant'", 'Admin reset page must not enforce tenant-only access')

    const adminUserDetail = read('app/api/admin/landlords/[id]/users/[userId]/route.ts')
    assertContains(adminUserDetail, 'deleteUser', 'Admin revoke route must delete the Supabase Auth user')
    assertContains(adminUserDetail, "remainingMembershipCount", 'Admin revoke route must check for other landlord memberships before deleting Auth')
    assertContains(adminUserDetail, /delete\(\)\s*\.eq\('user_id',\s*userId\)\s*\.eq\('landlord_id',\s*id\)/s, 'Admin revoke route must only remove the current landlord membership row')
    assertContains(adminUserDetail, 'At least one active owner must remain on this landlord.', 'Admin revoke route must protect the last active owner')

    const landlordPage = read('app/(protected)/landlords/[id]/page.tsx')
    assertContains(landlordPage, 'Revoke & Delete', 'Landlord page must expose a revoke action for team members')
    assertContains(landlordPage, 'email: string | null', 'Landlord page must show team member email to identify the account being revoked')

    const tenantInvite = read('app/api/tenants/[tenantId]/invite/route.ts')
    assertContains(tenantInvite, "data: { role: 'tenant', tenant_id: tenantId }", 'Tenant invite must remain tenant-scoped')
    assertContains(tenantInvite, '/auth/callback?next=/portal/set-password', 'Tenant invite must keep using the tenant callback')

    const portalSetPassword = read('app/portal/set-password/page.tsx')
    assertContains(portalSetPassword, "user_metadata?.role === 'tenant'", 'Tenant portal setup must keep tenant-only validation')

    console.log('verify-admin-invite-auth-flow: PASS')
}

try {
    main()
} catch (error) {
    console.error(`verify-admin-invite-auth-flow: FAIL - ${error.message}`)
    process.exit(1)
}

