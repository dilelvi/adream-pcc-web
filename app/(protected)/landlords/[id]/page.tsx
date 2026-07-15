'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'

interface Landlord {
    id: string
    name: string
    slug: string
    stripe_mode: 'test' | 'live'
    stripe_publishable_key: string | null
    is_active: boolean
    created_at: string
}

interface LandlordUser {
    id: string
    user_id: string
    email: string | null
    role: string
    is_active: boolean
    created_at: string
}

export default function LandlordDetailPage() {
    const params = useParams()
    const landlordId = params.id as string

    const [landlord, setLandlord] = useState<Landlord | null>(null)
    const [users, setUsers] = useState<LandlordUser[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const [inviteEmail, setInviteEmail] = useState('')
    const [inviteRole, setInviteRole] = useState('staff')
    const [inviting, setInviting] = useState(false)
    const [inviteMessage, setInviteMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
    const [revokingUserId, setRevokingUserId] = useState<string | null>(null)
    const [revokeMessage, setRevokeMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    useEffect(() => {
        async function load() {
            setLoading(true)
            setError(null)
            try {
                const [lRes, uRes] = await Promise.all([
                    fetch('/api/admin/landlords'),
                    fetch(`/api/admin/landlords/${landlordId}/users`),
                ])
                if (lRes.ok) {
                    const all: Landlord[] = await lRes.json()
                    setLandlord(all.find(l => l.id === landlordId) ?? null)
                }
                if (uRes.ok) {
                    setUsers(await uRes.json())
                }
            } catch (err: any) {
                setError(err.message)
            } finally {
                setLoading(false)
            }
        }
        load()
    }, [landlordId])

    async function handleInvite(e: React.FormEvent) {
        e.preventDefault()
        setInviting(true)
        setInviteMessage(null)
        try {
            const res = await fetch(`/api/admin/landlords/${landlordId}/users`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
            })
            if (!res.ok) throw new Error((await res.json()).error ?? 'Failed to invite')
            setInviteMessage({ type: 'success', text: `Invitation sent to ${inviteEmail}.` })
            setInviteEmail('')
        } catch (err: any) {
            setInviteMessage({ type: 'error', text: err.message })
        } finally {
            setInviting(false)
        }
    }

    async function handleRevoke(user: LandlordUser) {
        if (!window.confirm(`Remove ${user.email || user.user_id} from this landlord? Their Auth account will only be deleted if this is their last landlord membership.`)) return
        setRevokeMessage(null)
        setRevokingUserId(user.user_id)
        try {
            const res = await fetch(`/api/admin/landlords/${landlordId}/users/${user.user_id}`, {
                method: 'DELETE',
            })
            const json = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(json.error || 'Failed to revoke user')
            setRevokeMessage({
                type: 'success',
                text: json.deletedAuthUser
                    ? `Removed ${user.email || user.user_id} from this landlord and deleted their Auth account.`
                    : `Removed ${user.email || user.user_id} from this landlord. Their Auth account was kept for other landlord memberships.`,
            })
            await fetch(`/api/admin/landlords/${landlordId}/users`)
                .then(r => r.ok ? r.json() : [])
                .then(setUsers)
        } catch (err: any) {
            setRevokeMessage({ type: 'error', text: err.message })
        } finally {
            setRevokingUserId(null)
        }
    }

    if (loading) return <div className="py-8 px-4 text-sm text-gray-500">Loading…</div>
    if (error) return <div className="py-8 px-4 text-sm text-red-600">{error}</div>
    if (!landlord) return <div className="py-8 px-4 text-sm text-gray-500">Landlord not found.</div>

    const stripeConfigured = !!landlord.stripe_publishable_key

    return (
        <div className="max-w-2xl mx-auto py-8 px-4 space-y-8">
            <div>
                <Link href="/landlords" className="text-xs text-gray-400 hover:text-gray-600">
                    ← Landlords
                </Link>
                <h1 className="text-xl font-semibold mt-1">{landlord.name}</h1>
                <p className="text-xs text-gray-400 font-mono mt-0.5">{landlord.slug}</p>
            </div>

            <section>
                <div className="flex items-center justify-between mb-2">
                    <h2 className="text-sm font-semibold">Stripe</h2>
                    <Link
                        href={`/landlords/${landlordId}/stripe`}
                        className="text-xs text-blue-600 hover:underline"
                    >
                        Configure →
                    </Link>
                </div>
                <div className="flex items-center gap-3 text-sm">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        stripeConfigured ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                    }`}>
                        {stripeConfigured ? 'Configured' : 'Not configured'}
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        landlord.stripe_mode === 'live' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
                    }`}>
                        {landlord.stripe_mode}
                    </span>
                </div>
            </section>

            <section>
                <h2 className="text-sm font-semibold mb-3">Invite Team Member</h2>
                <form onSubmit={handleInvite} className="flex gap-2 flex-wrap">
                    <input
                        required
                        type="email"
                        placeholder="email@example.com"
                        value={inviteEmail}
                        onChange={e => setInviteEmail(e.target.value)}
                        className="flex-1 border border-gray-300 rounded px-3 py-2 text-sm min-w-48"
                    />
                    <select
                        value={inviteRole}
                        onChange={e => setInviteRole(e.target.value)}
                        className="border border-gray-300 rounded px-3 py-2 text-sm"
                    >
                        <option value="owner">Owner</option>
                        <option value="admin">Admin</option>
                        <option value="staff">Staff</option>
                        <option value="viewer">Viewer</option>
                    </select>
                    <button
                        type="submit"
                        disabled={inviting}
                        className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm px-4 py-2 rounded"
                    >
                        {inviting ? 'Inviting…' : 'Invite'}
                    </button>
                </form>
                {inviteMessage && (
                    <p className={`text-xs mt-2 ${inviteMessage.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>
                        {inviteMessage.text}
                    </p>
                )}
            </section>

            {users.length > 0 && (
            <section>
                <h2 className="text-sm font-semibold mb-3">Team Members</h2>
                {revokeMessage && (
                    <p className={`text-xs mb-2 ${revokeMessage.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>
                        {revokeMessage.text}
                    </p>
                )}
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-gray-200 text-left text-gray-500">
                            <th className="pb-2 font-medium text-xs">User ID</th>
                            <th className="pb-2 font-medium text-xs">Email</th>
                            <th className="pb-2 font-medium text-xs">Role</th>
                            <th className="pb-2 font-medium text-xs">Status</th>
                            <th className="pb-2 font-medium text-xs text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {users.map(u => (
                            <tr key={u.id} className="border-b border-gray-100">
                                <td className="py-2 font-mono text-xs text-gray-500">{u.user_id}</td>
                                <td className="py-2 text-xs text-gray-600">{u.email || '—'}</td>
                                <td className="py-2 text-xs">{u.role}</td>
                                <td className="py-2">
                                    <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                                        u.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'
                                    }`}>
                                        {u.is_active ? 'active' : 'inactive'}
                                    </span>
                                </td>
                                <td className="py-2 text-right">
                                    <button
                                        type="button"
                                        onClick={() => handleRevoke(u)}
                                        disabled={revokingUserId === u.user_id}
                                        className="text-xs font-bold text-red-600 hover:text-red-700 disabled:opacity-50"
                                    >
                                        {revokingUserId === u.user_id ? 'Revoking...' : 'Revoke & Delete'}
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </section>
            )}
        </div>
    )
}

