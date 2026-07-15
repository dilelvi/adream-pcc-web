import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAdminLandlordContext, assertLandlordAdminAccess } from '@/lib/landlord-access'

function isNotFoundError(error: any) {
    return error?.message?.toLowerCase().includes('not found')
}

export async function DELETE(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string; userId: string }> }
) {
    const { id, userId } = await params
    const ctx = await getAdminLandlordContext()
    if (!ctx.ok) return ctx.response

    try {
        assertLandlordAdminAccess(ctx.context, id)
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 403 })
    }

    if (ctx.context.user.id === userId) {
        return NextResponse.json(
            { error: 'You cannot revoke your own admin account from this screen.' },
            { status: 409 }
        )
    }

    const admin = createAdminClient()

    const { data: member, error: fetchError } = await admin
        .from('landlord_users')
        .select('user_id, landlord_id, role, is_active')
        .eq('landlord_id', id)
        .eq('user_id', userId)
        .maybeSingle()

    if (fetchError) return NextResponse.json({ error: fetchError.message }, { status: 500 })
    if (!member) {
        return NextResponse.json({ error: 'User not found in this landlord' }, { status: 404 })
    }

    if (member.role === 'owner') {
        const { count: activeOwnerCount, error: countError } = await admin
            .from('landlord_users')
            .select('id', { count: 'exact', head: true })
            .eq('landlord_id', id)
            .eq('role', 'owner')
            .eq('is_active', true)

        if (countError) return NextResponse.json({ error: countError.message }, { status: 500 })
        if ((activeOwnerCount ?? 0) <= 1) {
            return NextResponse.json(
                { error: 'At least one active owner must remain on this landlord.' },
                { status: 409 }
            )
        }
    }

    const { count: remainingMembershipCount, error: remainingMembershipError } = await admin
        .from('landlord_users')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .neq('landlord_id', id)

    if (remainingMembershipError) {
        return NextResponse.json({ error: remainingMembershipError.message }, { status: 500 })
    }

    const { error: deleteMembershipError } = await admin
        .from('landlord_users')
        .delete()
        .eq('user_id', userId)
        .eq('landlord_id', id)

    if (deleteMembershipError) {
        return NextResponse.json({ error: deleteMembershipError.message }, { status: 500 })
    }

    let deletedAuthUser = false

    if ((remainingMembershipCount ?? 0) === 0) {
        const { error: deleteAuthError } = await admin.auth.admin.deleteUser(userId)
        if (deleteAuthError && !isNotFoundError(deleteAuthError)) {
            return NextResponse.json({ error: deleteAuthError.message }, { status: 500 })
        }
        deletedAuthUser = true
    }

    return NextResponse.json({
        success: true,
        deletedAuthUser,
        deletedMemberships: true,
        remainingMembershipCount: remainingMembershipCount ?? 0,
    })
}

