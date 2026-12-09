import React, { useEffect, useState } from 'react';
import {
  ArrowUpDown,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Heart,
  LocateFixed,
  MapPin,
  Search,
  ShieldCheck,
  Ticket,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { Station } from '../types';

export interface SearchQueryParams {
  from: string;
  to: string;
  date: string;
  travelClass: string;
  passengers: number;
}

interface HomeViewProps {
  stations: Station[];
  onSearch: (params: SearchQueryParams) => void;
  onQuickPnr: (pnr?: string) => void;
  onViewSchedules: (trainQuery?: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  stations,
  onSearch,
  onQuickPnr,
  onViewSchedules,
}) => {
  const { user, apiFetch, refreshProfile } = useAuth();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [fromQuery, setFromQuery] = useState('New Delhi (NDLS)');
  const [toQuery, setToQuery] = useState('Mumbai Central (MMCT)');
  const [fromCode, setFromCode] = useState('NDLS');
  const [toCode, setToCode] = useState('MMCT');
  const [date, setDate] = useState(todayStr);
  const [travelClass, setTravelClass] = useState('ALL');
  const [passengers, setPassengers] = useState(1);
  const [formError, setFormError] = useState('');

  const [fromOpen, setFromOpen] = useState(false);
  const [toOpen, setToOpen] = useState(false);
  const [locatingNearMe, setLocatingNearMe] = useState(false);

  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [fbName, setFbName] = useState(user?.fullName || '');
  const [fbEmail, setFbEmail] = useState(user?.email || '');
  const [fbSubject, setFbSubject] = useState('');
  const [fbRating, setFbRating] = useState(5);
  const [fbMessage, setFbMessage] = useState('');
  const [fbStatus, setFbStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (user) {
      setFbName((prev) => prev || user.fullName);
      setFbEmail((prev) => prev || user.email);
    }
  }, [user]);

  const filterStations = (q: string) => {
    const clean = q.toLowerCase().trim();
    if (!clean) return stations.slice(0, 8);
    return stations
      .filter(
        (s) =>
          s.code.toLowerCase().includes(clean) ||
          s.name.toLowerCase().includes(clean) ||
          s.city.toLowerCase().includes(clean)
      )
      .slice(0, 8);
  };

  const resolveStationCode = (text: string, fallbackCode: string) => {
    const clean = text.trim();
    if (!clean) return '';
    const match = clean.match(/\(([A-Z]{2,5})\)/);
    if (match) return match[1];
    const lower = clean.toLowerCase();
    const direct =
      stations.find((s) => s.code.toLowerCase() === lower) ||
      stations.find((s) => s.name.toLowerCase() === lower || s.city.toLowerCase() === lower) ||
      stations.find(
        (s) =>
          s.name.toLowerCase().includes(lower) ||
          s.city.toLowerCase().includes(lower) ||
          s.code.toLowerCase().includes(lower)
      );
    return direct ? direct.code : fallbackCode;
  };

  const handleSwap = () => {
    setFromQuery(toQuery);
    setToQuery(fromQuery);
    setFromCode(toCode);
    setToCode(fromCode);
    setFormError('');
  };

  const handleFillNearestStation = () => {
    setFormError('');
    if (!navigator.geolocation) {
      setFormError('GPS location is unavailable here. Click "Station / Near Me" to pick an area.');
      return;
    }
    setLocatingNearMe(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await fetch(
            `/api/find-train/nearby?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}&limit=1`
          );
          const data = await res.json();
          const closest = data.nearestStations?.[0];
          if (closest) {
            setFromCode(closest.code);
            setFromQuery(`${closest.name} (${closest.code})`);
          }
        } catch {
          setFormError('Could not match your location to a railway station.');
        } finally {
          setLocatingNearMe(false);
        }
      },
      () => {
        setLocatingNearMe(false);
        setFormError('Location access was blocked. Use Station / Near Me to pick an area.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const resolvedFrom = resolveStationCode(fromQuery, fromCode);
    const resolvedTo = resolveStationCode(toQuery, toCode);

    if (!resolvedFrom || !resolvedTo) {
      setFormError('Please select valid source and destination stations.');
      return;
    }
    if (resolvedFrom === resolvedTo) {
      setFormError('Source and destination stations cannot be identical.');
      return;
    }
    if (date < todayStr) {
      setFormError('Journey date cannot be in the past.');
      return;
    }
    onSearch({
      from: resolvedFrom,
      to: resolvedTo,
      date,
      travelClass,
      passengers,
    });
  };

  const triggerPresetRoute = (fCode: string, tCode: string) => {
    const fSt = stations.find((s) => s.code === fCode);
    const tSt = stations.find((s) => s.code === tCode);
    if (fSt && tSt) {
      setFromCode(fSt.code);
      setFromQuery(`${fSt.name} (${fSt.code})`);
      setToCode(tSt.code);
      setToQuery(`${tSt.name} (${tSt.code})`);
    }
    onSearch({ from: fCode, to: tCode, date: todayStr, travelClass: 'ALL', passengers: 1 });
  };

  const handleSaveFavorite = async (fCode: string, tCode: string) => {
    if (!user) return;
    const current = user.favoriteRoutes || [];
    const exists = current.some((r) => r.from === fCode && r.to === tCode);
    const next = exists
      ? current.filter((r) => !(r.from === fCode && r.to === tCode))
      : [{ from: fCode, to: tCode }, ...current].slice(0, 6);
    const res = await apiFetch('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify({ favoriteRoutes: next }),
    });
    if (res.ok) {
      await refreshProfile();
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFbStatus(null);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: fbName,
          email: fbEmail,
          subject: fbSubject,
          rating: fbRating,
          message: fbMessage,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submission failed');
      setFbStatus({ type: 'ok', text: 'Thank you. Your feedback has been saved to the database.' });
      setFbSubject('');
      setFbMessage('');
    } catch (err: unknown) {
      setFbStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to send feedback.',
      });
    }
  };

  const popularCorridors = [
    {
      from: 'NDLS',
      to: 'MMCT',
      line: 'Western Corridor',
      title: 'New Delhi to Mumbai',
      train: '12952 Western Rajdhani (Demo)',
      duration: '15h 40m · 1,384 km',
      featured: true,
      image: '/src/assets/images/scenic_heritage_station_1796801964737.jpg',
    },
    {
      from: 'MMCT',
      to: 'ADI',
      line: 'Coastal Line',
      title: 'Mumbai to Ahmedabad',
      train: '20902 Vande Bharat Coastal (Demo)',
      duration: '5h 25m · 492 km',
      featured: false,
      image: '/src/assets/images/scenic_coastal_rail_1796801964275.jpg',
    },
    {
      from: 'NDLS',
      to: 'SBC',
      line: 'Deccan Trunk',
      title: 'New Delhi to Bengaluru',
      train: '12628 Southern Star (Demo)',
      duration: '40h 20m · 2,368 km',
      featured: false,
      image: '/src/assets/images/scenic_mountain_rail_1796801965377.jpg',
    },
  ];

  const faqs = [
    {
      q: 'How can I book a simulated train ticket on RailVista?',
      a: 'Select your source and destination stations in the search card above, choose your travel class, pick available berths on the coach layout, enter passenger details, and complete the demo payment step to generate an instant QR & PDF e-ticket.',
    },
    {
      q: 'How do I access and download my digital boarding pass?',
      a: 'Immediately after simulated payment—or anytime inside My Bookings and PNR Status—you can inspect your curved-route boarding pass, scan or verify the QR code, print it, or download a formatted PDF reservation slip.',
    },
    {
      q: 'How does seat locking prevent double booking?',
      a: 'Selecting seats opens a PostgreSQL database transaction with an advisory lock and reserves those berths for 10 minutes. Expired locks release automatically so concurrent travelers cannot book the same seat.',
    },
    {
      q: 'Is this connected to official railway servers or real payments?',
      a: 'No. RailVista is an educational railway reservation simulation platform. All schedules are demonstration data and all payment gateways are demo-only without collecting real card numbers or UPI PINs.',
    },
  ];

  return (
    <div className="space-y-16 pb-12">
      {/* Dark Obsidian / Crisp Hero Split Inspired by Dribbble RailMate */}
      <section className="bg-[#0D0E10] text-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-stretch">
            {/* Left Column: Editorial Headline + Stacked Quick Search Card */}
            <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
              <div>
                <p className="text-xs font-semibold text-[#FF551A]">
                  Educational Railway Reservation Simulation
                </p>
                <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-white sm:text-5xl text-balance leading-[1.1]">
                  Seamless and Smart Rail Travel in Your Pocket
                </h1>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-neutral-300">
                  Book simulated intercity tickets across 16 Indian railway hubs, choose exact coach berths with live seat locks, and verify digital boarding passes in seconds.
                </p>
              </div>

              {/* Stacked Dribbble-style "Where do you want to go?" Search Card */}
              <form
                onSubmit={handleSubmitSearch}
                className="rounded-2xl border border-neutral-800 bg-white p-5 text-neutral-900 shadow-2xl dark:bg-[#16171A] dark:text-white"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold">
                    Where do you want to go?
                  </h2>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onViewSchedules()}
                      className="text-xs font-semibold text-neutral-700 hover:text-[#FF551A] dark:text-neutral-300 dark:hover:text-[#FF551A]"
                    >
                      Station / Near Me
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickPnr()}
                      className="text-xs font-semibold text-[#FF551A] hover:underline"
                    >
                      PNR Status →
                    </button>
                  </div>
                </div>

                {/* Stacked From / To with Floating Circular Orange Swap Button */}
                <div className="relative space-y-2">
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-neutral-400" />
                    <input
                      type="text"
                      value={fromQuery}
                      onFocus={() => setFromOpen(true)}
                      onBlur={() => setTimeout(() => setFromOpen(false), 180)}
                      onChange={(e) => {
                        setFromQuery(e.target.value);
                        setFromCode('');
                        setFromOpen(true);
                      }}
                      placeholder="From station or city"
                      aria-label="From station"
                      className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] py-2.5 pl-10 pr-24 text-sm font-medium text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={locatingNearMe}
                      onClick={handleFillNearestStation}
                      title="Detect nearest station using my location"
                      className="absolute right-14 top-1.5 flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-[#FF551A] border border-neutral-200 hover:border-[#FF551A] disabled:opacity-60 dark:border-neutral-700 dark:bg-[#16171A]"
                    >
                      <LocateFixed className={`h-3 w-3 ${locatingNearMe ? 'animate-spin' : ''}`} />
                      Near Me
                    </button>
                    {fromOpen && (
                      <div className="absolute z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-neutral-200 bg-white py-1 shadow-xl dark:border-neutral-800 dark:bg-[#1B1C20]">
                        {filterStations(fromQuery).map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setFromCode(s.code);
                              setFromQuery(`${s.name} (${s.code})`);
                              setFromOpen(false);
                            }}
                            className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
                          >
                            <span className="font-medium text-neutral-900 dark:text-white">{s.name}</span>
                            <span className="font-mono font-bold text-[#FF551A]">{s.code}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Floating Circular Orange Swap Button */}
                  <button
                    type="button"
                    onClick={handleSwap}
                    aria-label="Swap source and destination stations"
                    className="absolute right-3 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-[#FF551A] text-white shadow-md transition-transform hover:scale-105 hover:bg-[#E0430D]"
                  >
                    <ArrowUpDown className="h-4 w-4" />
                  </button>

                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#FF551A]" />
                    <input
                      type="text"
                      value={toQuery}
                      onFocus={() => setToOpen(true)}
                      onBlur={() => setTimeout(() => setToOpen(false), 180)}
                      onChange={(e) => {
                        setToQuery(e.target.value);
                        setToCode('');
                        setToOpen(true);
                      }}
                      placeholder="To station or city"
                      aria-label="To station"
                      className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] py-2.5 pl-10 pr-12 text-sm font-medium text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                    />
                    {toOpen && (
                      <div className="absolute z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-neutral-200 bg-white py-1 shadow-xl dark:border-neutral-800 dark:bg-[#1B1C20]">
                        {filterStations(toQuery).map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setToCode(s.code);
                              setToQuery(`${s.name} (${s.code})`);
                              setToOpen(false);
                            }}
                            className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
                          >
                            <span className="font-medium text-neutral-900 dark:text-white">{s.name}</span>
                            <span className="font-mono font-bold text-[#FF551A]">{s.code}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Date, Travelers, Class Row */}
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="relative">
                    <Calendar className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
                    <input
                      type="date"
                      min={todayStr}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] py-2 pl-9 pr-2 font-mono text-xs tabular-nums text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                    />
                  </div>
                  <div className="relative">
                    <Users className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
                    <select
                      value={passengers}
                      onChange={(e) => setPassengers(Number(e.target.value))}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] py-2 pl-9 pr-2 font-mono text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                    >
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 1 ? 'Passenger' : 'Passengers'}
                        </option>
                      ))}
                    </select>
                  </div>
                  <select
                    value={travelClass}
                    onChange={(e) => setTravelClass(e.target.value)}
                    className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] px-3 py-2 text-xs font-medium text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                  >
                    <option value="ALL">All Classes</option>
                    <option value="1A">1A · First AC</option>
                    <option value="2A">2A · 2 Tier AC</option>
                    <option value="3A">3A · 3 Tier AC</option>
                    <option value="CC">CC · Chair Car</option>
                    <option value="SL">SL · Sleeper</option>
                  </select>
                </div>

                {formError && (
                  <p className="mt-2.5 text-xs font-medium text-red-600 dark:text-red-400">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#FF551A] py-3 text-sm font-semibold text-white transition-colors hover:bg-[#E0430D]"
                >
                  <Search className="h-4 w-4" />
                  Search Trains
                </button>

                {/* Quick Corridors + Recent/Favorites */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>Popular:</span>
                    {[
                      ['NDLS', 'MMCT'],
                      ['NDLS', 'HWH'],
                      ['PUNE', 'CSMT'],
                      ['SBC', 'MAS'],
                    ].map(([f, t]) => (
                      <button
                        key={`${f}-${t}`}
                        type="button"
                        onClick={() => triggerPresetRoute(f, t)}
                        className="font-mono font-semibold text-neutral-800 hover:text-[#FF551A] dark:text-neutral-200"
                      >
                        {f}→{t}
                      </button>
                    ))}
                  </div>
                  {user && user.recentSearches && user.recentSearches.length > 0 && (
                    <div className="flex items-center gap-2">
                      <span>Recent:</span>
                      {user.recentSearches.slice(0, 2).map((r, i) => (
                        <button
                          key={`${r.from}-${r.to}-${i}`}
                          type="button"
                          onClick={() => triggerPresetRoute(r.from, r.to)}
                          className="font-mono font-semibold text-[#FF551A] hover:underline"
                        >
                          {r.from}→{r.to}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </form>
            </div>

            {/* Right Column: Hero Express Visual & Boarding Pass Preview */}
            <div className="lg:col-span-6 flex flex-col gap-4">
              <div className="relative flex-1 min-h-[280px] overflow-hidden rounded-2xl border border-neutral-800">
                <img
                  src="/src/assets/images/hero_railway_express_1796801964708.jpg"
                  alt="High-speed express train crossing an elevated viaduct at golden hour"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0D0E10]/90 via-transparent to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[#FF551A]">
                      12952 · Western Rajdhani Demo
                    </p>
                    <p className="mt-0.5 font-display text-lg font-bold text-white">
                      New Delhi to Mumbai Central
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerPresetRoute('NDLS', 'MMCT')}
                    className="rounded-full bg-[#FF551A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E0430D]"
                  >
                    Explore Route
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Platform Metric Strip below hero split */}
          <div className="mt-10 grid grid-cols-2 gap-6 border-t border-neutral-800 pt-8 lg:grid-cols-4">
            <div>
              <p className="font-display text-3xl font-bold tabular-nums text-white">
                {stations.length || 16}+
              </p>
              <p className="mt-1 text-xs text-neutral-400">Connected Railway Hubs</p>
            </div>
            <div>
              <p className="font-display text-3xl font-bold tabular-nums text-white">10+</p>
              <p className="mt-1 text-xs text-neutral-400">Demonstration Express Trains</p>
            </div>
            <div>
              <p className="font-display text-3xl font-bold tabular-nums text-white">5 Classes</p>
              <p className="mt-1 text-xs text-neutral-400">Interactive Coach Berth Maps</p>
            </div>
            <div>
              <p className="font-display text-3xl font-bold tabular-nums text-[#FF551A]">100%</p>
              <p className="mt-1 text-xs text-neutral-400">Transactional SQL Seat Locking</p>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Corridors — Signature Dribbble Orange Card + Neutral Cards */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#FF551A]">Featured Corridors</p>
            <h2 className="mt-1 font-display text-2xl font-bold text-neutral-950 dark:text-white">
              Book tickets, track trains, and travel stress-free
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onViewSchedules()}
            className="text-sm font-semibold text-[#FF551A] hover:underline"
          >
            Find My Train & Timetable →
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
          {popularCorridors.map((corridor) => {
            const isFav = user?.favoriteRoutes?.some(
              (r) => r.from === corridor.from && r.to === corridor.to
            );
            return (
              <div
                key={`${corridor.from}-${corridor.to}`}
                className={`group overflow-hidden rounded-2xl border transition-transform duration-200 hover:-translate-y-0.5 ${
                  corridor.featured
                    ? 'border-[#FF551A] bg-[#FF551A] text-white'
                    : 'border-neutral-200 bg-white text-neutral-950 dark:border-neutral-800 dark:bg-[#16171A] dark:text-white'
                }`}
              >
                <div className="aspect-[4/3] w-full overflow-hidden">
                  <img
                    src={corridor.image}
                    alt={corridor.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="p-5">
                  <div
                    className={`flex items-center justify-between text-xs ${
                      corridor.featured
                        ? 'text-orange-100'
                        : 'text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    <span className="font-mono font-semibold">
                      {corridor.from} → {corridor.to} · {corridor.line}
                    </span>
                    <span className="font-mono tabular-nums">{corridor.duration}</span>
                  </div>
                  <h3 className="mt-1.5 font-display text-xl font-bold">{corridor.title}</h3>
                  <p
                    className={`mt-1 text-xs ${
                      corridor.featured
                        ? 'text-orange-100'
                        : 'text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    {corridor.train}
                  </p>
                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => triggerPresetRoute(corridor.from, corridor.to)}
                      className={`flex-1 rounded-full py-2.5 text-xs font-semibold transition-colors ${
                        corridor.featured
                          ? 'bg-white text-[#FF551A] hover:bg-orange-50'
                          : 'bg-[#FF551A] text-white hover:bg-[#E0430D]'
                      }`}
                    >
                      Check Seats
                    </button>
                    {user && (
                      <button
                        type="button"
                        onClick={() => handleSaveFavorite(corridor.from, corridor.to)}
                        aria-label="Toggle favorite route"
                        className={`rounded-full border p-2.5 transition-colors ${
                          corridor.featured
                            ? 'border-white/30 text-white hover:bg-white/10'
                            : isFav
                              ? 'border-[#FF551A] text-[#FF551A]'
                              : 'border-neutral-200 text-neutral-400 hover:text-neutral-700 dark:border-neutral-700'
                        }`}
                      >
                        <Heart className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Digital Boarding Pass Showcase + How It Works */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-center">
          {/* Left: 01-04 Editorial Flow */}
          <div className="lg:col-span-7 space-y-6">
            <div>
              <p className="text-xs font-semibold text-[#FF551A]">End-to-End Platform</p>
              <h2 className="mt-1 font-display text-2xl font-bold text-neutral-950 dark:text-white">
                How RailVista Reservation Works
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                {
                  num: '01.',
                  title: 'Search Corridors',
                  desc: 'Filter across departure windows, classes, train types, and fare ranges in real time.',
                },
                {
                  num: '02.',
                  title: 'Pick Berths Visually',
                  desc: 'Select green available seats in a coach layout with a 10-minute server-side lock.',
                },
                {
                  num: '03.',
                  title: 'Simulated Gateway',
                  desc: 'Compute server-authoritative fares and test both approved and declined demo payments.',
                },
                {
                  num: '04.',
                  title: 'Boarding Pass & PDF',
                  desc: 'Access your QR-verified ticket, check PNR status, or cancel to release seats.',
                },
              ].map((step) => (
                <div
                  key={step.num}
                  className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]"
                >
                  <span className="font-mono text-xs font-bold text-[#FF551A]">{step.num}</span>
                  <h3 className="mt-2 font-display text-base font-bold text-neutral-950 dark:text-white">
                    {step.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-6 pt-2 text-xs text-neutral-600 dark:text-neutral-400">
              <span className="flex items-center gap-1.5 font-medium">
                <ShieldCheck className="h-4 w-4 text-[#FF551A]" />
                Advisory-Locked Concurrency
              </span>
              <span className="flex items-center gap-1.5 font-medium">
                <Clock className="h-4 w-4 text-[#FF551A]" />
                RAC & Waitlist Simulation
              </span>
              <span className="flex items-center gap-1.5 font-medium">
                <Ticket className="h-4 w-4 text-[#FF551A]" />
                Instant PDF & QR Slips
              </span>
            </div>
          </div>

          {/* Right: Iconic Dribbble Boarding Pass Visual Card */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-lg dark:border-neutral-800 dark:bg-[#16171A]">
              <p className="text-center text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                Sample Boarding Pass Preview
              </p>

              {/* Curved Route Arc SVG */}
              <div className="mt-3">
                <p className="text-center font-mono text-xs font-bold text-neutral-900 dark:text-white">
                  1,384 KM
                </p>
                <svg viewBox="0 0 300 54" className="mx-auto w-full max-w-[260px]">
                  <path
                    d="M 24 40 Q 85 10, 150 28 T 276 14"
                    fill="none"
                    stroke="#FF551A"
                    strokeWidth="2"
                  />
                  <circle cx="24" cy="40" r="4.5" fill="#111827" stroke="#FFFFFF" strokeWidth="1.5" />
                  <circle cx="276" cy="14" r="4.5" fill="#FF551A" stroke="#FFFFFF" strokeWidth="1.5" />
                </svg>
                <div className="flex items-center justify-between px-2">
                  <div>
                    <p className="font-display text-xl font-bold text-neutral-950 dark:text-white">
                      NDLS
                    </p>
                    <p className="text-[11px] text-neutral-500">Departure</p>
                  </div>
                  <span className="rounded-lg bg-[#FF551A] px-3 py-1 font-mono text-xs font-semibold text-white">
                    15h 40m
                  </span>
                  <div className="text-right">
                    <p className="font-display text-xl font-bold text-neutral-950 dark:text-white">
                      MMCT
                    </p>
                    <p className="text-[11px] text-neutral-500">Arrival</p>
                  </div>
                </div>
              </div>

              {/* Signature Orange Train Header Block */}
              <div className="mt-4 rounded-2xl bg-[#FF551A] p-4 text-white">
                <div className="flex items-center justify-between text-xs font-mono">
                  <div>
                    <p className="opacity-80">Depart</p>
                    <p className="text-lg font-bold">16:55</p>
                  </div>
                  <div className="text-center">
                    <p className="font-mono text-xs font-bold tracking-wider">12952</p>
                    <p className="text-[10px] opacity-85">Western Rajdhani</p>
                  </div>
                  <div className="text-right">
                    <p className="opacity-80">Arrive</p>
                    <p className="text-lg font-bold">08:35</p>
                  </div>
                </div>
              </div>

              {/* Ticket Stub */}
              <div className="mt-3 rounded-2xl border border-dashed border-neutral-300 bg-[#F6F6F7] p-4 dark:border-neutral-700 dark:bg-[#0D0E10]">
                <div className="flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-neutral-950 dark:text-white">Demo Traveler</p>
                    <p className="text-[11px] text-neutral-500">AC 2 Tier · Coach A1</p>
                  </div>
                  <div className="text-right font-mono">
                    <p className="text-[11px] text-neutral-500">Seat</p>
                    <p className="font-bold text-neutral-950 dark:text-white">12 (LB)</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => triggerPresetRoute('NDLS', 'MMCT')}
                  className="mt-4 w-full rounded-full bg-[#FF551A] py-2.5 text-xs font-semibold text-white hover:bg-[#E0430D]"
                >
                  Book This Corridor Now
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ + Feedback Section */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <p className="text-xs font-semibold text-[#FF551A]">Co-Operative FAQ</p>
            <h2 className="mt-1 font-display text-2xl font-bold text-neutral-950 dark:text-white">
              Got Questions? We&apos;ve Got Answers
            </h2>
            <div className="mt-5 divide-y divide-neutral-200 rounded-2xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[#16171A]">
              {faqs.map((item, idx) => (
                <div key={idx} className="p-4">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left text-sm font-semibold text-neutral-950 dark:text-white"
                  >
                    <span>{item.q}</span>
                    {openFaq === idx ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-[#FF551A]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-neutral-400" />
                    )}
                  </button>
                  {openFaq === idx && (
                    <p className="mt-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                      {item.a}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6">
            <p className="text-xs font-semibold text-[#FF551A]">Helpdesk & Rating</p>
            <h2 className="mt-1 font-display text-2xl font-bold text-neutral-950 dark:text-white">
              Share Simulation Feedback
            </h2>
            <form
              onSubmit={handleFeedbackSubmit}
              className="mt-5 space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={fbName}
                  onChange={(e) => setFbName(e.target.value)}
                  placeholder="Your Name"
                  className="rounded-xl border border-neutral-200 bg-[#F6F6F7] px-3.5 py-2.5 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                />
                <input
                  type="email"
                  required
                  value={fbEmail}
                  onChange={(e) => setFbEmail(e.target.value)}
                  placeholder="Email Address"
                  className="rounded-xl border border-neutral-200 bg-[#F6F6F7] px-3.5 py-2.5 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  value={fbSubject}
                  onChange={(e) => setFbSubject(e.target.value)}
                  placeholder="Subject"
                  className="sm:col-span-2 rounded-xl border border-neutral-200 bg-[#F6F6F7] px-3.5 py-2.5 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                />
                <select
                  value={fbRating}
                  onChange={(e) => setFbRating(Number(e.target.value))}
                  className="rounded-xl border border-neutral-200 bg-[#F6F6F7] px-3 py-2.5 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                >
                  {[5, 4, 3, 2, 1].map((r) => (
                    <option key={r} value={r}>
                      {r} / 5 Rating
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={3}
                required
                value={fbMessage}
                onChange={(e) => setFbMessage(e.target.value)}
                placeholder="Write your feedback or support inquiry..."
                className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] px-3.5 py-2.5 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
              />
              {fbStatus && (
                <p
                  className={`text-xs font-medium ${
                    fbStatus.type === 'ok'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {fbStatus.text}
                </p>
              )}
              <button
                type="submit"
                className="rounded-full bg-[#FF551A] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#E0430D]"
              >
                Submit Feedback
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
};
