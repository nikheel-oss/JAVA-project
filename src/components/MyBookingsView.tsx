import React, { useEffect, useState } from 'react';
import {
  Bell,
  Download,
  ExternalLink,
  Plus,
  Printer,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { BookingRecord, SavedPassenger } from '../types';
import { downloadTicketPdf } from '../utils/pdfTicket';

interface MyBookingsViewProps {
  onOpenAuth: () => void;
  onViewPnr: (pnr: string) => void;
}

export const MyBookingsView: React.FC<MyBookingsViewProps> = ({ onOpenAuth, onViewPnr }) => {
  const { user, notifications, apiFetch, refreshProfile } = useAuth();
  const [tab, setTab] = useState<'bookings' | 'passengers' | 'profile'>('bookings');
  const [filter, setFilter] = useState<'ALL' | 'UPCOMING' | 'COMPLETED' | 'CANCELLED'>('ALL');
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [summary, setSummary] = useState({ total: 0, upcoming: 0, completed: 0, cancelled: 0 });
  const [loading, setLoading] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<BookingRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('Change in travel plans');
  const [cancelling, setCancelling] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // Saved Passengers
  const [savedPax, setSavedPax] = useState<SavedPassenger[]>([]);
  const [newPaxName, setNewPaxName] = useState('');
  const [newPaxAge, setNewPaxAge] = useState(28);
  const [newPaxGender, setNewPaxGender] = useState('Male');
  const [newPaxBerth, setNewPaxBerth] = useState('Lower');

  // Profile & Password
  const [profileName, setProfileName] = useState(user?.fullName || '');
  const [profilePhone, setProfilePhone] = useState(user?.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const loadBookings = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiFetch('/api/bookings/my');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(data.error || 'Unable to load bookings.');
        return;
      }
      setBookings(data.bookings || []);
      setSummary(data.summary || { total: 0, upcoming: 0, completed: 0, cancelled: 0 });
    } catch {
      setStatusMsg('Network error while loading your bookings.');
    } finally {
      setLoading(false);
    }
  };

  const loadSavedPax = async () => {
    if (!user) return;
    try {
      const res = await apiFetch('/api/passengers');
      if (res.ok) {
        const d = await res.json();
        setSavedPax(d.passengers || []);
      }
    } catch {
      // Non-blocking fallback
    }
  };

  useEffect(() => {
    if (user) {
      setProfileName(user.fullName);
      setProfilePhone(user.phone || '');
      loadBookings();
      loadSavedPax();
    }
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
          Sign in to access your bookings
        </h1>
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
          View upcoming journeys, download PDF e-tickets, manage saved passengers, or cancel reservations.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-6 rounded-full bg-[#FF551A] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#E0430D]"
        >
          Sign In / Register
        </button>
      </div>
    );
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const filteredBookings = bookings.filter((b) => {
    if (filter === 'ALL') return true;
    if (filter === 'CANCELLED') return b.bookingStatus === 'CANCELLED';
    if (filter === 'UPCOMING') return b.bookingStatus !== 'CANCELLED' && b.journeyDate >= todayStr;
    return b.bookingStatus !== 'CANCELLED' && b.journeyDate < todayStr;
  });

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setStatusMsg('');
    try {
      const res = await apiFetch(`/api/bookings/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cancellation failed.');
      setStatusMsg(
        `Ticket PNR ${cancelTarget.pnr} cancelled (Ref ${data.cancellation.cancellationRef}). Simulated refund ₹${data.cancellation.refundAmount.toFixed(2)} processed.`
      );
      setCancelTarget(null);
      await loadBookings();
      await refreshProfile();
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to cancel booking.');
    } finally {
      setCancelling(false);
    }
  };

  const handleAddSavedPax = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/passengers', {
        method: 'POST',
        body: JSON.stringify({
          fullName: newPaxName,
          age: newPaxAge,
          gender: newPaxGender,
          berthPreference: newPaxBerth,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(data.error || 'Failed to save passenger.');
        return;
      }
      setNewPaxName('');
      setStatusMsg('Saved passenger added.');
      await loadSavedPax();
    } catch {
      setStatusMsg('Network error while saving passenger.');
    }
  };

  const handleDeleteSavedPax = async (id: number) => {
    setStatusMsg('');
    try {
      const res = await apiFetch(`/api/passengers/${id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(data.error || 'Unable to delete saved passenger.');
        return;
      }
      await loadSavedPax();
    } catch {
      setStatusMsg('Network error while deleting saved passenger.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ fullName: profileName, phone: profilePhone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(data.error || 'Unable to update profile.');
        return;
      }
      setStatusMsg('Profile details updated.');
      await refreshProfile();
    } catch {
      setStatusMsg('Network error while saving profile.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json();
    if (res.ok) {
      setStatusMsg(data.message);
      setCurrentPassword('');
      setNewPassword('');
    } else {
      setStatusMsg(data.error || 'Password update failed.');
    }
  };

  const markNotificationsRead = async () => {
    await apiFetch('/api/notifications/read', { method: 'POST' });
    await refreshProfile();
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-neutral-200 pb-4 dark:border-neutral-800">
        <div>
          <h1 className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
            Passenger Dashboard
          </h1>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            Signed in as {user.fullName} ({user.email})
          </p>
        </div>

        <div className="flex gap-1 rounded-full bg-neutral-100 p-1 dark:bg-[#1B1C20]">
          {(
            [
              ['bookings', 'My Bookings'],
              ['passengers', 'Saved Passengers'],
              ['profile', 'Profile & Alerts'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === id
                  ? 'bg-[#FF551A] text-white shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-orange-200 bg-orange-50/70 px-4 py-3 text-xs font-medium text-neutral-900 dark:border-[#FF551A]/40 dark:bg-[#FF551A]/10 dark:text-orange-200">
          {statusMsg}
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#16171A]">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Total Bookings</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">
            {summary.total}
          </p>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#16171A]">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Upcoming Journeys</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#FF551A]">
            {summary.upcoming}
          </p>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#16171A]">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Completed Journeys</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {summary.completed}
          </p>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#16171A]">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Cancelled Tickets</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-600 dark:text-red-400">
            {summary.cancelled}
          </p>
        </div>
      </div>

      {/* TAB 1: BOOKING HISTORY */}
      {tab === 'bookings' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(['ALL', 'UPCOMING', 'COMPLETED', 'CANCELLED'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  filter === f
                    ? 'bg-[#FF551A] text-white'
                    : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-[#16171A] dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {loading ? (
            <p className="py-10 text-center text-sm text-neutral-500 dark:text-neutral-400">
              Loading your reservations...
            </p>
          ) : filteredBookings.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 bg-white p-10 text-center dark:border-neutral-800 dark:bg-[#16171A]">
              <p className="font-display text-base font-bold text-neutral-950 dark:text-white">
                No reservations in this category
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Search for a train from the homepage to book your first simulated journey.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredBookings.map((b) => (
                <div
                  key={b.id}
                  className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-100 pb-3.5 dark:border-neutral-800">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="font-bold text-[#FF551A]">PNR {b.pnr}</span>
                        <span>·</span>
                        <span>{b.journeyDate}</span>
                        <span>·</span>
                        <span>Class {b.travelClass}</span>
                        <span>·</span>
                        <span
                          className={`font-bold ${
                            b.bookingStatus === 'CANCELLED'
                              ? 'text-red-600 dark:text-red-400'
                              : b.bookingStatus === 'CONFIRMED'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {b.bookingStatus}
                        </span>
                      </div>
                      <h2 className="mt-1 font-display text-lg font-bold text-neutral-950 dark:text-white">
                        {b.train.trainNumber} · {b.train.name}
                      </h2>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400">
                        {b.sourceStation.name} ({b.departureTime}) → {b.destinationStation.name} ({b.arrivalTime})
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="font-mono text-lg font-bold tabular-nums text-neutral-950 dark:text-white">
                        ₹{b.totalFare.toFixed(2)}
                      </p>
                      <p className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                        {b.payment?.paymentMethod} · {b.payment?.status}
                      </p>
                    </div>
                  </div>

                  {/* Passengers */}
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {b.passengers.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-xl bg-neutral-50 px-3 py-2 text-xs dark:bg-[#1B1C20]"
                      >
                        <p className="font-semibold text-neutral-950 dark:text-white">
                          {p.fullName} ({p.age}/{p.gender})
                        </p>
                        <p className="font-mono text-neutral-600 dark:text-neutral-300">
                          {p.passengerStatus}{' '}
                          {p.coachCode && p.seatNumber
                            ? `· ${p.coachCode}-${p.seatNumber} (${p.berthType})`
                            : p.waitlistPosition
                              ? `· Pos ${p.waitlistPosition}`
                              : ''}
                        </p>
                      </div>
                    ))}
                  </div>

                  {b.cancellation && (
                    <p className="mt-3 font-mono text-xs text-red-700 dark:text-red-300">
                      Cancelled ({b.cancellation.cancellationRef}) · Refund ₹{b.cancellation.refundAmount.toFixed(2)} ({b.cancellation.refundStatus})
                    </p>
                  )}

                  {/* Actions */}
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
                    <button
                      type="button"
                      onClick={() => downloadTicketPdf(b)}
                      className="flex items-center gap-1.5 rounded-full bg-[#FF551A] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#E0430D]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => onViewPnr(b.pnr)}
                      className="flex items-center gap-1.5 rounded-full border border-neutral-200 px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      View PNR
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="flex items-center gap-1.5 rounded-full border border-neutral-200 px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print
                    </button>
                    {b.bookingStatus !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(b)}
                        className="ml-auto flex items-center gap-1.5 rounded-full border border-red-200 px-3.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/30"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel Ticket
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SAVED PASSENGERS */}
      {tab === 'passengers' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleAddSavedPax}
            className="lg:col-span-5 space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 h-fit dark:border-neutral-800 dark:bg-[#16171A]"
          >
            <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
              Add Frequent Passenger
            </h2>
            <div>
              <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Full Name
              </label>
              <input
                type="text"
                required
                value={newPaxName}
                onChange={(e) => setNewPaxName(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Age
                </label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  required
                  value={newPaxAge}
                  onChange={(e) => setNewPaxAge(Number(e.target.value))}
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Gender
                </label>
                <select
                  value={newPaxGender}
                  onChange={(e) => setNewPaxGender(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-2 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Berth
                </label>
                <select
                  value={newPaxBerth}
                  onChange={(e) => setNewPaxBerth(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-2 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
                >
                  <option value="Lower">Lower</option>
                  <option value="Middle">Middle</option>
                  <option value="Upper">Upper</option>
                  <option value="Window">Window</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-full bg-[#FF551A] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E0430D]"
            >
              <Plus className="h-4 w-4" />
              Save Passenger
            </button>
          </form>

          <div className="lg:col-span-7 space-y-2.5">
            {savedPax.length === 0 ? (
              <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-[#16171A] dark:text-neutral-400">
                No saved passengers yet. Add frequent co-travelers for one-click booking fill.
              </div>
            ) : (
              savedPax.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-2xl border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-[#16171A]"
                >
                  <div>
                    <p className="text-sm font-semibold text-neutral-950 dark:text-white">{p.fullName}</p>
                    <p className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                      {p.age} yrs · {p.gender} · Pref: {p.berthPreference}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteSavedPax(p.id)}
                    className="rounded-full p-2 text-neutral-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    aria-label="Delete saved passenger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PROFILE, CHANGE PASSWORD & NOTIFICATIONS */}
      {tab === 'profile' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 space-y-6">
            <form
              onSubmit={handleSaveProfile}
              className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]"
            >
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-neutral-950 dark:text-white">
                <UserCheck className="h-4 w-4 text-[#FF551A]" />
                Account Profile
              </h2>
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 font-mono text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
                />
              </div>
              <button
                type="submit"
                className="rounded-full bg-[#FF551A] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E0430D]"
              >
                Save Profile
              </button>
            </form>

            <form
              onSubmit={handleChangePassword}
              className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]"
            >
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                Change / Set Account Password
              </h2>
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Current Password (leave blank if Google-only account)
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  New Password (min 6 characters)
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
                />
              </div>
              <button
                type="submit"
                className="rounded-full border border-neutral-200 px-5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:text-white dark:hover:bg-neutral-800"
              >
                Update Password
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-neutral-950 dark:text-white">
                <Bell className="h-4 w-4 text-[#FF551A]" />
                Booking & Cancellation Alerts
              </h2>
              <button
                type="button"
                onClick={markNotificationsRead}
                className="text-xs font-semibold text-[#FF551A] hover:underline"
              >
                Mark all read
              </button>
            </div>

            <div className="space-y-2.5">
              {notifications.length === 0 ? (
                <p className="text-sm text-neutral-500 dark:text-neutral-400">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-3 text-xs ${
                      n.isRead
                        ? 'border-neutral-100 bg-neutral-50/70 dark:border-neutral-800 dark:bg-[#1B1C20]/60'
                        : 'border-orange-200 bg-orange-50/70 dark:border-[#FF551A]/40 dark:bg-[#FF551A]/10'
                    }`}
                  >
                    <p className="font-semibold text-neutral-950 dark:text-white">{n.title}</p>
                    <p className="mt-1 text-neutral-600 dark:text-neutral-300">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cancellation Confirmation Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#16171A]">
            <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
              Confirm Ticket Cancellation
            </h2>
            <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
              Cancelling PNR <span className="font-mono font-bold text-[#FF551A]">{cancelTarget.pnr}</span> ({cancelTarget.train.trainNumber} · {cancelTarget.journeyDate}) will release all assigned seats immediately.
            </p>
            <div className="mt-4">
              <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Reason for Cancellation
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="rounded-full border border-neutral-200 px-4 py-2 text-xs font-semibold text-neutral-700 dark:border-neutral-700 dark:text-neutral-200"
              >
                Keep Ticket
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleConfirmCancel}
                className="rounded-full bg-red-600 px-5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {cancelling ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
