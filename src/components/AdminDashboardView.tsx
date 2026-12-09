import React, { useEffect, useState } from 'react';
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  ArcElement,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { Plus, Search, Shield, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { BookingRecord, FareRule, Station, TrainSummary } from '../types';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

interface AdminDashboardViewProps {
  onOpenAdminAuth: () => void;
}

interface AnalyticsPayload {
  kpis: {
    totalUsers: number;
    totalTrains: number;
    totalBookings: number;
    confirmedTickets: number;
    cancelledTickets: number;
    simulatedRevenue: number;
  };
  dailyStats: { date: string; bookings: number; revenue: number }[];
  popularRoutes: { route: string; count: number }[];
  classDistribution: { travelClass: string; count: number }[];
}

interface AdminUserRow {
  id: number;
  email: string;
  fullName: string;
  phone: string;
  role: string;
  isActive: boolean;
}

interface FeedbackRow {
  id: number;
  name: string;
  email: string;
  subject: string;
  rating: number;
  message: string;
  status: string;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({ onOpenAdminAuth }) => {
  const { user, apiFetch } = useAuth();
  const [section, setSection] = useState<
    'analytics' | 'trains' | 'stations' | 'bookings' | 'users' | 'fares'
  >('analytics');
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [trains, setTrains] = useState<TrainSummary[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [fareRules, setFareRules] = useState<FareRule[]>([]);
  const [feedbackRows, setFeedbackRows] = useState<FeedbackRow[]>([]);
  const [pnrSearch, setPnrSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [adminError, setAdminError] = useState('');

  // Add Train Form
  const [newTrainNum, setNewTrainNum] = useState('');
  const [newTrainName, setNewTrainName] = useState('');
  const [newTrainType, setNewTrainType] = useState('Superfast');
  const [newSrcId, setNewSrcId] = useState<number>(0);
  const [newDstId, setNewDstId] = useState<number>(0);
  const [newDep, setNewDep] = useState('08:30');
  const [newArr, setNewArr] = useState('17:45');
  const [newDist, setNewDist] = useState(650);

  // Add Station Form
  const [stCode, setStCode] = useState('');
  const [stName, setStName] = useState('');
  const [stCity, setStCity] = useState('');
  const [stState, setStState] = useState('');
  const [stZone, setStZone] = useState('NR');
  const [stPlatforms, setStPlatforms] = useState(6);

  // Add Coach Form
  const [coachTrainId, setCoachTrainId] = useState<number>(0);
  const [coachCode, setCoachCode] = useState('B3');
  const [coachClass, setCoachClass] = useState('3A');
  const [coachSeats, setCoachSeats] = useState(32);

  // Live Status Form
  const [schedTrainId, setSchedTrainId] = useState<number>(0);
  const [schedDate, setSchedDate] = useState(new Date().toISOString().slice(0, 10));
  const [schedStatus, setSchedStatus] = useState('On Time');
  const [schedDelay, setSchedDelay] = useState(0);
  const [schedStation, setSchedStation] = useState('');

  const loadAllAdminData = async () => {
    if (!user || user.role !== 'admin') return;
    setLoadingAdmin(true);
    setAdminError('');
    try {
      const [anRes, trRes, stRes, bkRes, usRes, frRes, fbRes] = await Promise.all([
        apiFetch('/api/admin/analytics'),
        fetch('/api/trains'),
        fetch('/api/stations'),
        apiFetch('/api/admin/bookings'),
        apiFetch('/api/admin/users'),
        fetch('/api/fare-rules'),
        apiFetch('/api/admin/feedback'),
      ]);

      if (!anRes.ok) {
        const errPayload = await anRes.json().catch(() => ({}));
        setAdminError(errPayload.error || 'Unable to load admin analytics.');
      } else {
        setAnalytics(await anRes.json());
      }

      if (trRes.ok) {
        const td = await trRes.json();
        setTrains(td.trains || []);
        if (td.trains?.length > 0 && !coachTrainId) {
          setCoachTrainId(td.trains[0].id);
          setSchedTrainId(td.trains[0].id);
        }
      }
      if (stRes.ok) {
        const sd = await stRes.json();
        setStations(sd.stations || []);
        if (sd.stations?.length >= 2 && !newSrcId) {
          setNewSrcId(sd.stations[0].id);
          setNewDstId(sd.stations[1].id);
        }
      }
      if (bkRes.ok) setBookings((await bkRes.json()).bookings || []);
      if (usRes.ok) setUsersList((await usRes.json()).users || []);
      if (frRes.ok) setFareRules((await frRes.json()).fareRules || []);
      if (fbRes.ok) setFeedbackRows((await fbRes.json()).feedback || []);
    } catch {
      setAdminError('Network error while loading administrator console data.');
    } finally {
      setLoadingAdmin(false);
    }
  };

  useEffect(() => {
    loadAllAdminData();
  }, [user]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <Shield className="mx-auto h-10 w-10 text-[#FF551A]" />
        <h1 className="mt-3 font-display text-2xl font-bold text-neutral-950 dark:text-white">
          Administrator Console Access
        </h1>
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
          Sign in with an administrator account or claim initial admin setup to manage trains, stations, coaches, fare rules, users, and booking analytics.
        </p>
        <button
          type="button"
          onClick={onOpenAdminAuth}
          className="mt-6 rounded-full bg-[#FF551A] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#E0430D]"
        >
          Sign In / Setup Admin
        </button>
      </div>
    );
  }

  const handleAddTrain = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    const res = await apiFetch('/api/admin/trains', {
      method: 'POST',
      body: JSON.stringify({
        trainNumber: newTrainNum,
        name: newTrainName,
        trainType: newTrainType,
        sourceStationId: newSrcId,
        destinationStationId: newDstId,
        departureTime: newDep,
        arrivalTime: newArr,
        durationMinutes: 555,
        distanceKm: newDist,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setNotice(`Train ${d.train.trainNumber} added with default coaches.`);
      setNewTrainNum('');
      setNewTrainName('');
      await loadAllAdminData();
    } else {
      setNotice(d.error || 'Failed to add train.');
    }
  };

  const handleToggleTrainActive = async (t: TrainSummary) => {
    setNotice('');
    try {
      const res = await apiFetch(`/api/admin/trains/${t.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !t.isActive }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(d.error || 'Failed to update train status.');
        return;
      }
      setNotice(`Train ${t.trainNumber} ${!t.isActive ? 'enabled' : 'disabled'}.`);
      await loadAllAdminData();
    } catch {
      setNotice('Network error while toggling train status.');
    }
  };

  const handleDeleteTrain = async (id: number) => {
    const res = await apiFetch(`/api/admin/trains/${id}`, { method: 'DELETE' });
    const d = await res.json();
    if (!res.ok) setNotice(d.error || 'Unable to delete train.');
    await loadAllAdminData();
  };

  const handleUpdateLiveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    try {
      const res = await apiFetch('/api/admin/schedules', {
        method: 'PATCH',
        body: JSON.stringify({
          trainId: schedTrainId,
          journeyDate: schedDate,
          status: schedStatus,
          delayMinutes: schedDelay,
          currentStationCode: schedStation,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setNotice('Live simulation schedule updated.');
        await loadAllAdminData();
      } else {
        setNotice(d.error || 'Unable to update live simulation schedule.');
      }
    } catch {
      setNotice('Network error while updating schedule.');
    }
  };

  const handleAddStation = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/stations', {
      method: 'POST',
      body: JSON.stringify({
        code: stCode,
        name: stName,
        city: stCity,
        state: stState,
        zone: stZone,
        platforms: stPlatforms,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setNotice(`Station ${d.station.code} added.`);
      setStCode('');
      setStName('');
      setStCity('');
      setStState('');
      await loadAllAdminData();
    } else {
      setNotice(d.error || 'Failed to add station.');
    }
  };

  const handleDeleteStation = async (id: number) => {
    const res = await apiFetch(`/api/admin/stations/${id}`, { method: 'DELETE' });
    const d = await res.json();
    if (!res.ok) setNotice(d.error || 'Unable to delete station.');
    await loadAllAdminData();
  };

  const handleAddCoach = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/coaches', {
      method: 'POST',
      body: JSON.stringify({
        trainId: coachTrainId,
        coachCode,
        travelClass: coachClass,
        totalSeats: coachSeats,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setNotice(`Coach ${d.coach.coachCode} (${coachSeats} seats) generated.`);
      await loadAllAdminData();
    } else {
      setNotice(d.error || 'Failed to add coach.');
    }
  };

  const handleSearchAdminBookings = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    try {
      const res = await apiFetch(`/api/admin/bookings?pnr=${encodeURIComponent(pnrSearch)}`);
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setBookings(d.bookings || []);
      } else {
        setNotice(d.error || 'Failed to search bookings.');
      }
    } catch {
      setNotice('Network error while searching bookings.');
    }
  };

  const handleAdminCancelBooking = async (bookingId: number) => {
    setNotice('');
    try {
      const res = await apiFetch(`/api/bookings/${bookingId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Administrative cancellation' }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setNotice('Booking cancelled and seats released.');
        await loadAllAdminData();
      } else {
        setNotice(d.error || 'Unable to cancel booking.');
      }
    } catch {
      setNotice('Network error while cancelling booking.');
    }
  };

  const handleToggleUserStatus = async (u: AdminUserRow) => {
    setNotice('');
    try {
      const res = await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(d.error || 'Unable to update user status.');
        return;
      }
      setNotice(`User ${u.email} ${!u.isActive ? 'activated' : 'deactivated'}.`);
      await loadAllAdminData();
    } catch {
      setNotice('Network error while updating user status.');
    }
  };

  const handleUpdateFareRule = async (rule: FareRule) => {
    setNotice('');
    try {
      const res = await apiFetch(`/api/admin/fare-rules/${rule.id}`, {
        method: 'PUT',
        body: JSON.stringify(rule),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setNotice(`Fare rule for ${rule.travelClass} updated.`);
        await loadAllAdminData();
      } else {
        setNotice(d.error || `Failed to update fare rule for ${rule.travelClass}.`);
      }
    } catch {
      setNotice('Network error while updating fare rule.');
    }
  };

  const barData = {
    labels: analytics?.dailyStats.map((d) => d.date.slice(5)) || [],
    datasets: [
      {
        label: 'Bookings',
        data: analytics?.dailyStats.map((d) => d.bookings) || [],
        backgroundColor: '#FF551A',
        borderRadius: 8,
      },
    ],
  };

  const doughnutData = {
    labels: analytics?.classDistribution.map((c) => c.travelClass) || ['3A'],
    datasets: [
      {
        data:
          analytics && analytics.classDistribution.length > 0
            ? analytics.classDistribution.map((c) => c.count)
            : [1],
        backgroundColor: ['#FF551A', '#10B981', '#26282E', '#F59E0B', '#737373'],
      },
    ],
  };

  const inputCls =
    'rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white';

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-neutral-200 pb-4 dark:border-neutral-800">
        <div>
          <p className="text-xs font-semibold text-[#FF551A]">
            Railway Operations & Administration
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-neutral-950 dark:text-white">
            Admin Control Console
          </h1>
        </div>

        <div className="flex flex-wrap gap-1 rounded-full bg-neutral-100 p-1 dark:bg-[#1B1C20]">
          {(
            [
              ['analytics', 'Analytics'],
              ['trains', 'Trains & Live'],
              ['stations', 'Stations & Coaches'],
              ['bookings', 'Bookings'],
              ['users', 'Users'],
              ['fares', 'Fares & Feedback'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                section === id
                  ? 'bg-[#FF551A] text-white shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-orange-200 bg-orange-50/70 px-4 py-2.5 text-xs font-medium text-neutral-900 dark:border-[#FF551A]/40 dark:bg-[#FF551A]/10 dark:text-orange-200">
          {notice}
        </div>
      )}

      {/* ANALYTICS SECTION */}
      {section === 'analytics' && !analytics && (
        <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center dark:border-neutral-800 dark:bg-[#16171A]">
          {loadingAdmin ? (
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Loading administrator analytics...
            </p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm font-medium text-red-600 dark:text-red-400">
                {adminError || 'Analytics data is currently unavailable.'}
              </p>
              <button
                type="button"
                onClick={loadAllAdminData}
                className="rounded-full bg-[#FF551A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#E0430D]"
              >
                Retry
              </button>
            </div>
          )}
        </div>
      )}

      {section === 'analytics' && analytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ['Total Users', analytics.kpis.totalUsers],
              ['Total Trains', analytics.kpis.totalTrains],
              ['Total Bookings', analytics.kpis.totalBookings],
              ['Confirmed', analytics.kpis.confirmedTickets],
              ['Cancelled', analytics.kpis.cancelledTickets],
              ['Sim. Revenue', `₹${analytics.kpis.simulatedRevenue.toFixed(0)}`],
            ].map(([label, val]) => (
              <div
                key={String(label)}
                className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#16171A]"
              >
                <p className="text-xs text-neutral-500 dark:text-neutral-400">{label}</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-neutral-950 dark:text-white">
                  {val}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]">
              <h2 className="mb-4 font-display text-base font-bold text-neutral-950 dark:text-white">
                Daily Simulated Bookings (Last 7 Days)
              </h2>
              <div className="h-64">
                <Bar
                  data={barData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                  }}
                />
              </div>
            </div>

            <div className="lg:col-span-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]">
              <h2 className="mb-4 font-display text-base font-bold text-neutral-950 dark:text-white">
                Bookings by Class
              </h2>
              <div className="h-52 flex items-center justify-center">
                <Doughnut
                  data={doughnutData}
                  options={{ responsive: true, maintainAspectRatio: false }}
                />
              </div>
              <div className="mt-4 border-t border-neutral-100 pt-3 dark:border-neutral-800">
                <p className="mb-2 text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                  Popular Corridors
                </p>
                {analytics.popularRoutes.length === 0 ? (
                  <p className="text-xs text-neutral-400">No bookings recorded yet.</p>
                ) : (
                  analytics.popularRoutes.map((r) => (
                    <div key={r.route} className="flex justify-between py-0.5 font-mono text-xs">
                      <span>{r.route}</span>
                      <span className="font-bold text-[#FF551A]">{r.count}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TRAINS & LIVE STATUS */}
      {section === 'trains' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleAddTrain}
              className="lg:col-span-7 space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]"
            >
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                Add Demonstration Train
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  placeholder="Train # (e.g. 12055)"
                  value={newTrainNum}
                  onChange={(e) => setNewTrainNum(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
                <input
                  type="text"
                  required
                  placeholder="Train Name"
                  value={newTrainName}
                  onChange={(e) => setNewTrainName(e.target.value)}
                  className={`${inputCls} sm:col-span-2`}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <select
                  value={newTrainType}
                  onChange={(e) => setNewTrainType(e.target.value)}
                  className={inputCls}
                >
                  <option value="Rajdhani">Rajdhani</option>
                  <option value="Shatabdi">Shatabdi</option>
                  <option value="Vande Bharat">Vande Bharat</option>
                  <option value="Superfast">Superfast</option>
                  <option value="Express">Express</option>
                </select>
                <select
                  value={newSrcId}
                  onChange={(e) => setNewSrcId(Number(e.target.value))}
                  className={inputCls}
                >
                  {stations.map((s) => (
                    <option key={s.id} value={s.id}>
                      From: {s.code} ({s.city})
                    </option>
                  ))}
                </select>
                <select
                  value={newDstId}
                  onChange={(e) => setNewDstId(Number(e.target.value))}
                  className={inputCls}
                >
                  {stations.map((s) => (
                    <option key={s.id} value={s.id}>
                      To: {s.code} ({s.city})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <input
                  type="time"
                  value={newDep}
                  onChange={(e) => setNewDep(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
                <input
                  type="time"
                  value={newArr}
                  onChange={(e) => setNewArr(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
                <input
                  type="number"
                  min={50}
                  value={newDist}
                  onChange={(e) => setNewDist(Number(e.target.value))}
                  placeholder="Distance km"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <button
                type="submit"
                className="flex items-center gap-1.5 rounded-full bg-[#FF551A] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E0430D]"
              >
                <Plus className="h-4 w-4" />
                Add Train
              </button>
            </form>

            <form
              onSubmit={handleUpdateLiveSchedule}
              className="lg:col-span-5 space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]"
            >
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                Update Live Simulation Status
              </h2>
              <select
                value={schedTrainId}
                onChange={(e) => setSchedTrainId(Number(e.target.value))}
                className={`${inputCls} w-full`}
              >
                {trains.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.trainNumber} · {t.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
                <select
                  value={schedStatus}
                  onChange={(e) => setSchedStatus(e.target.value)}
                  className={inputCls}
                >
                  <option value="On Time">On Time</option>
                  <option value="Delayed">Delayed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  value={schedDelay}
                  onChange={(e) => setSchedDelay(Number(e.target.value))}
                  placeholder="Delay mins"
                  className={`${inputCls} font-mono`}
                />
                <input
                  type="text"
                  value={schedStation}
                  onChange={(e) => setSchedStation(e.target.value.toUpperCase())}
                  placeholder="Current station code"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <button
                type="submit"
                className="rounded-full bg-neutral-950 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-[#FF551A] dark:hover:bg-[#E0430D]"
              >
                Save Live Telemetry
              </button>
            </form>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#16171A]">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-[#1B1C20]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Train</th>
                  <th className="px-4 py-3 font-semibold">Corridor</th>
                  <th className="px-4 py-3 font-semibold">Classes</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {trains.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3">
                      <span className="font-mono font-bold text-[#FF551A]">
                        {t.trainNumber}
                      </span>{' '}
                      · {t.name}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {t.sourceStation?.code} → {t.destinationStation?.code}
                    </td>
                    <td className="px-4 py-3 font-mono">{t.classes.join(', ')}</td>
                    <td className="px-4 py-3 font-semibold">
                      {t.isActive ? 'Active' : 'Inactive'}
                    </td>
                    <td className="px-4 py-3 text-right space-x-3">
                      <button
                        type="button"
                        onClick={() => handleToggleTrainActive(t)}
                        className="font-semibold text-[#FF551A] hover:underline"
                      >
                        {t.isActive ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTrain(t.id)}
                        className="text-red-600 hover:underline dark:text-red-400"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* STATIONS & COACHES */}
      {section === 'stations' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleAddStation}
              className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]"
            >
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                Add Railway Station
              </h2>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Code (e.g. VSKP)"
                  value={stCode}
                  onChange={(e) => setStCode(e.target.value.toUpperCase())}
                  className={`${inputCls} font-mono`}
                />
                <input
                  type="text"
                  required
                  placeholder="Station Name"
                  value={stName}
                  onChange={(e) => setStName(e.target.value)}
                  className={`${inputCls} col-span-2`}
                />
              </div>
              <div className="grid grid-cols-4 gap-2">
                <input
                  type="text"
                  required
                  placeholder="City"
                  value={stCity}
                  onChange={(e) => setStCity(e.target.value)}
                  className={inputCls}
                />
                <input
                  type="text"
                  required
                  placeholder="State"
                  value={stState}
                  onChange={(e) => setStState(e.target.value)}
                  className={inputCls}
                />
                <input
                  type="text"
                  placeholder="Zone"
                  value={stZone}
                  onChange={(e) => setStZone(e.target.value.toUpperCase())}
                  className={`${inputCls} font-mono`}
                />
                <input
                  type="number"
                  min={1}
                  value={stPlatforms}
                  onChange={(e) => setStPlatforms(Number(e.target.value))}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <button
                type="submit"
                className="rounded-full bg-[#FF551A] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E0430D]"
              >
                Save Station
              </button>
            </form>

            <form
              onSubmit={handleAddCoach}
              className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]"
            >
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                Add Coach & Auto-Generate Seats
              </h2>
              <select
                value={coachTrainId}
                onChange={(e) => setCoachTrainId(Number(e.target.value))}
                className={`${inputCls} w-full`}
              >
                {trains.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.trainNumber} · {t.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={coachCode}
                  onChange={(e) => setCoachCode(e.target.value.toUpperCase())}
                  placeholder="Coach Code (e.g. B3)"
                  className={`${inputCls} font-mono`}
                />
                <select
                  value={coachClass}
                  onChange={(e) => setCoachClass(e.target.value)}
                  className={inputCls}
                >
                  <option value="1A">1A</option>
                  <option value="2A">2A</option>
                  <option value="3A">3A</option>
                  <option value="SL">SL</option>
                  <option value="CC">CC</option>
                </select>
                <input
                  type="number"
                  min={8}
                  max={72}
                  value={coachSeats}
                  onChange={(e) => setCoachSeats(Number(e.target.value))}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <button
                type="submit"
                className="rounded-full bg-neutral-950 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-[#FF551A] dark:hover:bg-[#E0430D]"
              >
                Attach Coach
              </button>
            </form>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#16171A]">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-[#1B1C20]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Code</th>
                  <th className="px-4 py-2.5 font-semibold">Name</th>
                  <th className="px-4 py-2.5 font-semibold">City / State</th>
                  <th className="px-4 py-2.5 font-semibold">Zone / Platforms</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {stations.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-mono font-bold text-[#FF551A]">{s.code}</td>
                    <td className="px-4 py-2.5">{s.name}</td>
                    <td className="px-4 py-2.5">
                      {s.city}, {s.state}
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {s.zone} · {s.platforms} PF
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteStation(s.id)}
                        className="text-red-600 hover:underline dark:text-red-400"
                      >
                        <Trash2 className="inline h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BOOKINGS MANAGEMENT */}
      {section === 'bookings' && (
        <div className="space-y-4">
          <form onSubmit={handleSearchAdminBookings} className="flex gap-2 max-w-md">
            <input
              type="text"
              value={pnrSearch}
              onChange={(e) => setPnrSearch(e.target.value)}
              placeholder="Filter by PNR..."
              className={`${inputCls} flex-1 font-mono bg-white dark:bg-[#16171A]`}
            />
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-full bg-[#FF551A] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E0430D]"
            >
              <Search className="h-3.5 w-3.5" />
              Search
            </button>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#16171A]">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-[#1B1C20]">
                <tr>
                  <th className="px-4 py-3 font-semibold">PNR</th>
                  <th className="px-4 py-3 font-semibold">Train & Date</th>
                  <th className="px-4 py-3 font-semibold">Passengers</th>
                  <th className="px-4 py-3 font-semibold">Amount & Pay</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono font-bold text-[#FF551A]">{b.pnr}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">
                        {b.train?.trainNumber} ({b.sourceStation?.code}→{b.destinationStation?.code})
                      </p>
                      <p className="font-mono text-neutral-500 dark:text-neutral-400">
                        {b.journeyDate} · {b.travelClass}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {b.passengers.map((p) => p.fullName).join(', ')}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      ₹{b.totalFare.toFixed(2)} · {b.payment?.status}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold">{b.bookingStatus}</td>
                    <td className="px-4 py-3 text-right">
                      {b.bookingStatus !== 'CANCELLED' && (
                        <button
                          type="button"
                          onClick={() => handleAdminCancelBooking(b.id)}
                          className="font-semibold text-red-600 hover:underline dark:text-red-400"
                        >
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* USERS MANAGEMENT */}
      {section === 'users' && (
        <div className="space-y-4">
          <input
            type="text"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search users by name or email..."
            className="w-full max-w-md rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#16171A] dark:text-white"
          />
          <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#16171A]">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-[#1B1C20]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Name</th>
                  <th className="px-4 py-3 font-semibold">Email</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Account Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {usersList
                  .filter(
                    (u) =>
                      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
                      u.fullName.toLowerCase().includes(userSearch.toLowerCase())
                  )
                  .map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-medium">{u.fullName}</td>
                      <td className="px-4 py-3 font-mono">{u.email}</td>
                      <td className="px-4 py-3 font-mono font-semibold">{u.role}</td>
                      <td className="px-4 py-3">
                        {u.isActive ? 'Active' : 'Deactivated'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleToggleUserStatus(u)}
                          className="font-semibold text-[#FF551A] hover:underline"
                        >
                          {u.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* FARE RULES & FEEDBACK */}
      {section === 'fares' && (
        <div className="space-y-8">
          <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#16171A]">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-[#1B1C20]">
                <tr>
                  <th className="px-3 py-3 font-semibold">Class</th>
                  <th className="px-3 py-3 font-semibold">Base ₹</th>
                  <th className="px-3 py-3 font-semibold">Per Km ₹</th>
                  <th className="px-3 py-3 font-semibold">Res. ₹</th>
                  <th className="px-3 py-3 font-semibold">GST %</th>
                  <th className="px-3 py-3 font-semibold">Cancel Fee %</th>
                  <th className="px-3 py-3 font-semibold text-right">Save</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {fareRules.map((rule) => (
                  <tr key={rule.id}>
                    <td className="px-3 py-2.5 font-mono font-bold">
                      {rule.travelClass} · {rule.className}
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        value={rule.baseFare}
                        onChange={(e) =>
                          setFareRules((prev) =>
                            prev.map((r) =>
                              r.id === rule.id ? { ...r, baseFare: Number(e.target.value) } : r
                            )
                          )
                        }
                        className="w-20 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1 font-mono dark:border-neutral-800 dark:bg-[#1B1C20]"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        step="0.05"
                        value={rule.perKmRate}
                        onChange={(e) =>
                          setFareRules((prev) =>
                            prev.map((r) =>
                              r.id === rule.id ? { ...r, perKmRate: Number(e.target.value) } : r
                            )
                          )
                        }
                        className="w-20 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1 font-mono dark:border-neutral-800 dark:bg-[#1B1C20]"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        value={rule.reservationCharge}
                        onChange={(e) =>
                          setFareRules((prev) =>
                            prev.map((r) =>
                              r.id === rule.id ? { ...r, reservationCharge: Number(e.target.value) } : r
                            )
                          )
                        }
                        className="w-20 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1 font-mono dark:border-neutral-800 dark:bg-[#1B1C20]"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        value={rule.gstPercent}
                        onChange={(e) =>
                          setFareRules((prev) =>
                            prev.map((r) =>
                              r.id === rule.id ? { ...r, gstPercent: Number(e.target.value) } : r
                            )
                          )
                        }
                        className="w-16 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1 font-mono dark:border-neutral-800 dark:bg-[#1B1C20]"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        value={rule.cancellationFeePercent}
                        onChange={(e) =>
                          setFareRules((prev) =>
                            prev.map((r) =>
                              r.id === rule.id
                                ? { ...r, cancellationFeePercent: Number(e.target.value) }
                                : r
                            )
                          )
                        }
                        className="w-16 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1 font-mono dark:border-neutral-800 dark:bg-[#1B1C20]"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleUpdateFareRule(rule)}
                        className="rounded-full bg-[#FF551A] px-3.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#E0430D]"
                      >
                        Update
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]">
            <h2 className="mb-3 font-display text-base font-bold text-neutral-950 dark:text-white">
              Submitted Support & Feedback Messages
            </h2>
            {feedbackRows.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                No feedback messages submitted yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {feedbackRows.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-xl border border-neutral-100 bg-neutral-50/70 p-3.5 text-xs dark:border-neutral-800 dark:bg-[#1B1C20]"
                  >
                    <div className="flex justify-between font-semibold">
                      <span>
                        {f.subject} · Rating {f.rating}/5
                      </span>
                      <span className="font-mono text-[#FF551A]">{f.status}</span>
                    </div>
                    <p className="mt-1 text-neutral-600 dark:text-neutral-300">{f.message}</p>
                    <p className="mt-1 text-neutral-400">
                      From: {f.name} ({f.email})
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
