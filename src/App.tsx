import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BrandLogoMark, Navbar, type AppPage } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { HomeView, type SearchQueryParams } from './components/HomeView';
import { SearchResultsView } from './components/SearchResultsView';
import { BookingFlowView } from './components/BookingFlowView';
import { TrainDetailsModal } from './components/TrainDetailsModal';
import { SchedulesView } from './components/SchedulesView';
import { PnrStatusView } from './components/PnrStatusView';
import { MyBookingsView } from './components/MyBookingsView';
import { AdminDashboardView } from './components/AdminDashboardView';
import type { Station, TrainSearchResult } from './types';

function AppShell() {
  const { apiFetch, darkMode, toggleDarkMode } = useAuth();
  const [page, setPage] = useState<AppPage>('home');
  const [stations, setStations] = useState<Station[]>([]);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialTab, setAuthInitialTab] = useState<'login' | 'register' | 'admin-claim'>('login');

  const [searchQuery, setSearchQuery] = useState<SearchQueryParams | null>(null);
  const [searchResults, setSearchResults] = useState<TrainSearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');

  const [bookingContext, setBookingContext] = useState<{
    train: TrainSearchResult;
    travelClass: string;
    journeyDate: string;
    passengersCount: number;
  } | null>(null);

  const [detailTrainId, setDetailTrainId] = useState<number | null>(null);
  const [pnrPrefill, setPnrPrefill] = useState('');
  const [findTrainPrefill, setFindTrainPrefill] = useState('');

  useEffect(() => {
    fetch('/api/stations')
      .then((r) => r.json())
      .then((d) => setStations(d.stations || []))
      .catch(() => {});
  }, []);

  const openAuth = (tab: 'login' | 'register' | 'admin-claim' = 'login') => {
    setAuthInitialTab(tab);
    setAuthModalOpen(true);
  };

  const handleSearch = async (params: SearchQueryParams) => {
    setSearchQuery(params);
    setBookingContext(null);
    setPage('search');
    setSearchLoading(true);
    setSearchError('');

    try {
      const qs = new URLSearchParams({
        from: params.from,
        to: params.to,
        date: params.date,
        class: params.travelClass,
        passengers: String(params.passengers),
      });
      const res = await apiFetch(`/api/trains/search?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setSearchError(data.error || 'Unable to search trains.');
        setSearchResults([]);
      } else {
        setSearchResults(data.trains || []);
      }
    } catch {
      setSearchError('Network error while searching trains.');
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSelectTrainClass = (train: TrainSearchResult, travelClass: string) => {
    setBookingContext({
      train,
      travelClass,
      journeyDate: searchQuery?.date || new Date().toISOString().slice(0, 10),
      passengersCount: searchQuery?.passengers || 1,
    });
  };

  const handleBookFromDetails = async (trainId: number, travelClass: string) => {
    const existing = searchResults.find((t) => t.id === trainId);
    if (existing) {
      handleSelectTrainClass(existing, travelClass);
      setPage('search');
      return;
    }
    try {
      const today = new Date().toISOString().slice(0, 10);
      const res = await fetch(`/api/trains/${trainId}?date=${today}`);
      if (!res.ok) return;
      const data = await res.json();
      const firstStop = data.route?.[0];
      const lastStop = data.route?.[data.route.length - 1];
      if (firstStop && lastStop) {
        const searchRes = await apiFetch(
          `/api/trains/search?from=${firstStop.station.code}&to=${lastStop.station.code}&date=${today}&passengers=1`
        );
        if (searchRes.ok) {
          const sd = await searchRes.json();
          const matched = (sd.trains || []).find((t: TrainSearchResult) => t.id === trainId);
          if (matched) {
            setSearchQuery({
              from: firstStop.station.code,
              to: lastStop.station.code,
              date: today,
              travelClass,
              passengers: 1,
            });
            setSearchResults(sd.trains || []);
            setBookingContext({
              train: matched,
              travelClass,
              journeyDate: today,
              passengersCount: 1,
            });
            setPage('search');
          }
        }
      }
    } catch {
      // Non-blocking fallback if train details lookup fails
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F6F7] text-neutral-950 dark:bg-[#0D0E10] dark:text-neutral-100">
      <Navbar
        currentPage={page}
        onNavigate={(p) => {
          setBookingContext(null);
          if (p === 'schedules') setFindTrainPrefill('');
          if (p === 'pnr') setPnrPrefill('');
          setPage(p);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenAuth={openAuth}
      />

      <main className="flex-1 pb-20 md:pb-8">
        {page === 'home' && (
          <HomeView
            stations={stations}
            onSearch={handleSearch}
            onQuickPnr={(pnr) => {
              setPnrPrefill(pnr || '');
              setPage('pnr');
            }}
            onViewSchedules={(trainQuery) => {
              setFindTrainPrefill(trainQuery || '');
              setPage('schedules');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {page === 'search' && bookingContext && (
          <BookingFlowView
            train={bookingContext.train}
            initialClass={bookingContext.travelClass}
            journeyDate={bookingContext.journeyDate}
            initialPassengersCount={bookingContext.passengersCount}
            onBack={() => setBookingContext(null)}
            onOpenAuth={() => openAuth('login')}
            onGoToBookings={() => {
              setBookingContext(null);
              setPage('bookings');
            }}
          />
        )}

        {page === 'search' && !bookingContext && searchQuery && (
          <SearchResultsView
            query={searchQuery}
            results={searchResults}
            loading={searchLoading}
            error={searchError}
            onBack={() => setPage('home')}
            onViewTrainDetails={(id) => setDetailTrainId(id)}
            onSelectTrainClass={handleSelectTrainClass}
          />
        )}

        {page === 'schedules' && (
          <SchedulesView
            initialQuery={findTrainPrefill}
            onViewTrainDetails={(id) => setDetailTrainId(id)}
          />
        )}

        {page === 'pnr' && <PnrStatusView initialPnr={pnrPrefill} />}

        {page === 'bookings' && (
          <MyBookingsView
            onOpenAuth={() => openAuth('login')}
            onViewPnr={(pnr) => {
              setPnrPrefill(pnr);
              setPage('pnr');
            }}
          />
        )}

        {page === 'admin' && (
          <AdminDashboardView onOpenAdminAuth={() => openAuth('admin-claim')} />
        )}
      </main>

      {/* Bold Orange Rounded Footer Block inspired by Dribbble Frame 4 */}
      <footer className="no-print mx-auto w-full max-w-7xl px-4 pb-24 md:pb-8 sm:px-6 lg:px-8">
        <div className="rounded-3xl bg-[#FF551A] px-6 py-10 text-white sm:px-10">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
            <div className="md:col-span-5">
              <div className="flex items-center gap-2.5">
                <BrandLogoMark size={32} inverted />
                <span className="font-display text-xl font-bold tracking-tight">
                  RailVista
                </span>
              </div>
              <p className="mt-3 max-w-sm text-xs leading-relaxed text-orange-100">
                Educational Railway Reservation Simulation System. Demonstration train schedules, simulated payment gateways, and academic e-tickets only — not affiliated with any official railway authority.
              </p>
            </div>

            <div className="md:col-span-3 text-xs space-y-2">
              <p className="font-semibold text-white">Platform</p>
              <div className="flex flex-col items-start gap-1.5 text-orange-100">
                <button type="button" onClick={() => setPage('home')} className="hover:text-white">
                  Book Tickets
                </button>
                <button type="button" onClick={() => setPage('schedules')} className="hover:text-white">
                  Find My Train &amp; Schedules
                </button>
                <button type="button" onClick={() => setPage('pnr')} className="hover:text-white">
                  PNR Status
                </button>
                <button type="button" onClick={() => setPage('bookings')} className="hover:text-white">
                  My Bookings
                </button>
              </div>
            </div>

            <div className="md:col-span-4 text-xs space-y-2">
              <p className="font-semibold text-white">Support & Theme</p>
              <p className="text-orange-100">
                Helpdesk: support@railvista-sim.edu · +91 1800-000-0139
              </p>
              <button
                type="button"
                onClick={toggleDarkMode}
                className="mt-2 inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 font-semibold text-white transition-colors hover:bg-white/25"
              >
                {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                {darkMode ? 'Light Appearance' : 'Dark Appearance'}
              </button>
            </div>
          </div>

          <div className="mt-8 border-t border-white/20 pt-5 text-xs text-orange-100">
            © 2026 RailVista Educational Railway Simulation. Demonstration schedules & simulated payments.
          </div>
        </div>
      </footer>

      <AuthModal
        isOpen={authModalOpen}
        initialTab={authInitialTab}
        onClose={() => setAuthModalOpen(false)}
      />

      <TrainDetailsModal
        trainId={detailTrainId}
        journeyDate={searchQuery?.date || new Date().toISOString().slice(0, 10)}
        fromCode={searchQuery?.from}
        toCode={searchQuery?.to}
        onClose={() => setDetailTrainId(null)}
        onBookTrain={handleBookFromDetails}
        onTrackLive={(trainNumber) => {
          setFindTrainPrefill(trainNumber);
          setPage('schedules');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
