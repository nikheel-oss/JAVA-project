import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  Globe,
  History,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Search,
  Train,
  X,
} from 'lucide-react';
import type { TrainSummary } from '../types';

interface SchedulesViewProps {
  initialQuery?: string;
  onViewTrainDetails: (trainId: number) => void;
}

interface FindTrainStop {
  stopNumber: number;
  stationCode: string;
  stationName: string;
  arrivalTime: string;
  departureTime: string;
  haltMinutes: string;
  distanceKm: string;
  day: string;
  platform: string;
  status: 'departed' | 'current' | 'upcoming' | 'unknown';
}

interface LiveLookupData {
  trainNumber?: string;
  trainName?: string;
  trainType?: string;
  source?: string;
  destination?: string;
  runningDays?: string;
  liveStatus?: {
    statusText?: string;
    currentLocation?: string;
    lastUpdated?: string;
    delayMinutes?: number;
    nextStation?: string;
  };
  stops?: FindTrainStop[];
  summary?: string;
}

interface SimulationMatch {
  id: number;
  trainNumber: string;
  name: string;
  trainType: string;
  source: string;
  sourceCode: string;
  destination: string;
  destinationCode: string;
  departureTime: string;
  arrivalTime: string;
  distanceKm: number;
  operatingDays: string;
  coachComposition?: string[];
  liveStatus: {
    status: string;
    delayMinutes: number;
    currentStationCode: string;
  };
  stops: FindTrainStop[];
}

interface FindTrainResponse {
  query: string;
  journeyDate: string;
  simulationMatches: SimulationMatch[];
  portalLinks: { label: string; url: string; description: string }[];
  liveLookup: LiveLookupData | null;
  liveRawText?: string | null;
  sources: { title: string; uri: string }[];
  liveError: string | null;
}

interface BetweenTrainResult {
  id: number;
  trainNumber: string;
  name: string;
  trainType: string;
  fromStation: { code: string; name: string };
  toStation: { code: string; name: string };
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  distanceKm: number;
  operatingDays: string;
  classes: string[];
  liveStatus: { status: string; delayMinutes: number; currentStationCode: string };
}

interface SuggestTrainItem {
  id: number;
  trainNumber: string;
  name: string;
  trainType: string;
}

interface SuggestStationItem {
  id: number;
  code: string;
  name: string;
  city: string;
}

interface NearbyStationItem {
  id: number;
  code: string;
  name: string;
  city: string;
  state: string;
  zone: string;
  platforms: number;
  distanceKm: number;
  trainCount: number;
  sampleTrains: {
    id: number;
    trainNumber: string;
    name: string;
    departureTime: string;
    destinationCode: string;
  }[];
}

interface StationBoardTrain {
  id: number;
  trainNumber: string;
  name: string;
  trainType: string;
  role: 'ORIGIN' | 'PASSING' | 'TERMINATING';
  origin: { code: string; name: string; city: string } | null;
  finalDestination: { code: string; name: string; city: string } | null;
  arrivalTime: string;
  departureTime: string;
  haltMinutes: number;
  platformNumber: string;
  dayNumber: number;
  operatingDays: string;
  classes: string[];
  liveStatus: { status: string; delayMinutes: number; currentStationCode: string };
}

interface StationBoardResponse {
  station: {
    id: number;
    code: string;
    name: string;
    city: string;
    state: string;
    zone: string;
    platforms: number;
  };
  totalTrains: number;
  trains: StationBoardTrain[];
  externalLinks: { label: string; url: string; description: string }[];
}

interface RecentTrackItem {
  type: 'train' | 'route' | 'station';
  label: string;
  query: string;
  from?: string;
  to?: string;
}

const RECENT_STORAGE_KEY = 'railvista_recent_track_v1';

const COPY = {
  en: {
    badge: 'Where Is My Train · Station, Location & Live Tracking',
    heading: 'Find Trains by Station, Location, or Train Number',
    sub: 'No need to memorize train numbers. Pick any railway station or use your GPS location to view live arrivals and departures, search trains between cities, or track a specific train.',
    tabStation: 'By Station / Near Me',
    tabBetween: 'From → To Stations',
    tabTrack: 'By Train No. / Name',
    stationPlaceholder: 'Enter station or city (e.g. Vadodara, Kanpur, Delhi, NDLS)...',
    stationBtn: 'Live Station Board',
    nearMeBtn: 'Use My Location',
    locatingGps: 'Detecting Location...',
    trackPlaceholder: 'Search Train No. or Name (e.g. 12951, 12952, Rajdhani)...',
    trackBtn: 'Track Train',
    locating: 'Locating Train...',
    fromPlaceholder: 'Departure station (e.g. NDLS)...',
    toPlaceholder: 'Destination station (e.g. MMCT)...',
    searchBetweenBtn: 'Find Trains',
    searchingBetween: 'Searching...',
    yesterday: 'Yesterday',
    today: 'Today',
    tomorrow: 'Tomorrow',
    recentTitle: 'Recent Searches',
    clear: 'Clear',
    journeyTimeline: 'Journey Timeline',
    coachPosition: 'Coach Position & Rake Order',
    runningDays: 'Running Days',
    crossed: 'Crossed',
    currentLoc: 'Current Location',
    upcoming: 'Upcoming',
    portalsTitle: 'WhereIsMyTrain.org.in & Official Indian Railways Trackers',
  },
  hi: {
    badge: 'व्हेयर इज़ माय ट्रेन · स्टेशन, लोकेशन और लाइव ट्रैकिंग',
    heading: 'स्टेशन, लोकेशन या ट्रेन नंबर से ट्रेन खोजें',
    sub: 'ट्रेन नंबर याद रखने की ज़रूरत नहीं। किसी भी स्टेशन या अपनी GPS लोकेशन से लाइव ट्रेन बोर्ड देखें, दो स्टेशनों के बीच ट्रेन खोजें या ट्रेन ट्रैक करें।',
    tabStation: 'स्टेशन / नज़दीकी ट्रेनें',
    tabBetween: 'स्टेशन से स्टेशन',
    tabTrack: 'ट्रेन नंबर / नाम',
    stationPlaceholder: 'स्टेशन या शहर लिखें (जैसे वडोदरा, कानपुर, दिल्ली, NDLS)...',
    stationBtn: 'स्टेशन बोर्ड देखें',
    nearMeBtn: 'मेरी लोकेशन चुनें',
    locatingGps: 'लोकेशन खोज रहे हैं...',
    trackPlaceholder: 'ट्रेन नंबर या नाम लिखें (जैसे 12951, 12952, राजधानी)...',
    trackBtn: 'ट्रेन ट्रैक करें',
    locating: 'खोज रहे हैं...',
    fromPlaceholder: 'प्रस्थान स्टेशन (जैसे NDLS)...',
    toPlaceholder: 'गंतव्य स्टेशन (जैसे MMCT)...',
    searchBetweenBtn: 'ट्रेन खोजें',
    searchingBetween: 'खोज रहे हैं...',
    yesterday: 'कल (बीता)',
    today: 'आज',
    tomorrow: 'कल (आगामी)',
    recentTitle: 'हालिया खोजें',
    clear: 'साफ़ करें',
    journeyTimeline: 'यात्रा टाइमलाइन (Journey Timeline)',
    coachPosition: 'कोच पोजीशन (Coach Position)',
    runningDays: 'चलने के दिन',
    crossed: 'पहुँच चुकी',
    currentLoc: 'वर्तमान लोकेशन',
    upcoming: 'आगामी',
    portalsTitle: 'WhereIsMyTrain.org.in और आधिकारिक लाइव ट्रैकिंग पोर्टल',
  },
} as const;

export const SchedulesView: React.FC<SchedulesViewProps> = ({
  initialQuery = '',
  onViewTrainDetails,
}) => {
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const tCopy = COPY[lang];

  const [activeTab, setActiveTab] = useState<'station' | 'between' | 'track'>(
    initialQuery && initialQuery.trim().length >= 2 ? 'track' : 'station'
  );
  const [trains, setTrains] = useState<TrainSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');

  // Track Train state
  const [findQuery, setFindQuery] = useState(initialQuery || '12952');
  const [findDay, setFindDay] = useState<'yesterday' | 'today' | 'tomorrow'>('today');
  const [findLoading, setFindLoading] = useState(false);
  const [findError, setFindError] = useState('');
  const [findResult, setFindResult] = useState<FindTrainResponse | null>(null);
  const [trainSuggestOpen, setTrainSuggestOpen] = useState(false);
  const [trainSuggestions, setTrainSuggestions] = useState<SuggestTrainItem[]>([]);

  // Find Trains Between Stations state
  const [fromInput, setFromInput] = useState('New Delhi (NDLS)');
  const [toInput, setToInput] = useState('Mumbai Central (MMCT)');
  const [fromCode, setFromCode] = useState('NDLS');
  const [toCode, setToCode] = useState('MMCT');
  const [fromSuggestOpen, setFromSuggestOpen] = useState(false);
  const [toSuggestOpen, setToSuggestOpen] = useState(false);
  const [stationSuggestions, setStationSuggestions] = useState<SuggestStationItem[]>([]);
  const [betweenLoading, setBetweenLoading] = useState(false);
  const [betweenError, setBetweenError] = useState('');
  const [betweenResults, setBetweenResults] = useState<{
    from: string;
    to: string;
    fromName?: string;
    toName?: string;
    trains: BetweenTrainResult[];
    externalBetweenUrl: string;
  } | null>(null);

  // Station Board & Location ("Near Me") state
  const [stationQueryInput, setStationQueryInput] = useState('New Delhi (NDLS)');
  const [stationSuggestOpen, setStationSuggestOpen] = useState(false);
  const [stationBoardLoading, setStationBoardLoading] = useState(false);
  const [stationBoardError, setStationBoardError] = useState('');
  const [stationBoard, setStationBoard] = useState<StationBoardResponse | null>(null);
  const [stationRoleFilter, setStationRoleFilter] = useState<'ALL' | 'ORIGIN' | 'PASSING' | 'TERMINATING'>('ALL');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [nearbyStations, setNearbyStations] = useState<NearbyStationItem[]>([]);
  const [nearbyCoordsLabel, setNearbyCoordsLabel] = useState('');

  // Recent searches (non-sensitive UI preference)
  const [recentItems, setRecentItems] = useState<RecentTrackItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as RecentTrackItem[]) : [];
    } catch {
      return [];
    }
  });

  const saveRecentItem = useCallback((item: RecentTrackItem) => {
    setRecentItems((prev) => {
      const next = [item, ...prev.filter((p) => p.label !== item.label)].slice(0, 6);
      try {
        window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  const clearRecentItems = () => {
    setRecentItems([]);
    try {
      window.localStorage.removeItem(RECENT_STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    fetch('/api/trains')
      .then((r) => r.json())
      .then((d) => setTrains(d.trains || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Autocomplete fetch helper
  const loadSuggestions = useCallback(async (q: string) => {
    try {
      const res = await fetch(`/api/find-train/suggest?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const d = await res.json();
        setTrainSuggestions(d.trains || []);
        setStationSuggestions(d.stations || []);
      }
    } catch {
      // Ignore transient autocomplete failures
    }
  }, []);

  useEffect(() => {
    loadSuggestions('');
  }, [loadSuggestions]);

  const runFindMyTrain = useCallback(
    async (queryText: string, dayValue: 'yesterday' | 'today' | 'tomorrow') => {
      const clean = queryText.trim();
      if (clean.length < 2) {
        setFindError('Enter a train number (e.g., 12951) or train name.');
        return;
      }
      setFindLoading(true);
      setFindError('');
      try {
        const res = await fetch('/api/find-my-train', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: clean, day: dayValue }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Unable to fetch train schedule and location.');
        }
        setFindResult(data);
        saveRecentItem({ type: 'train', label: clean, query: clean });
      } catch (err: unknown) {
        setFindError(err instanceof Error ? err.message : 'Unable to reach Find My Train lookup.');
      } finally {
        setFindLoading(false);
      }
    },
    [saveRecentItem]
  );

  const runBetweenSearch = useCallback(
    async (fCode: string, tCode: string) => {
      if (!fCode || !tCode) {
        setBetweenError('Please choose both departure and destination stations.');
        return;
      }
      if (fCode === tCode) {
        setBetweenError('Departure and destination stations cannot be identical.');
        return;
      }
      setBetweenLoading(true);
      setBetweenError('');
      try {
        const res = await fetch(
          `/api/find-train/between?from=${encodeURIComponent(fCode)}&to=${encodeURIComponent(tCode)}`
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to find trains.');
        setBetweenResults(data);
        saveRecentItem({
          type: 'route',
          label: `${fCode} → ${tCode}`,
          query: `${fCode}-${tCode}`,
          from: fCode,
          to: tCode,
        });
      } catch (err: unknown) {
        setBetweenError(err instanceof Error ? err.message : 'Unable to search corridor trains.');
      } finally {
        setBetweenLoading(false);
      }
    },
    [saveRecentItem]
  );

  const loadStationBoard = useCallback(
    async (stationText: string, role: 'ALL' | 'ORIGIN' | 'PASSING' | 'TERMINATING' = 'ALL') => {
      const clean = stationText.trim();
      if (!clean) {
        setStationBoardError('Enter any station name, city, or code.');
        return;
      }
      setStationBoardLoading(true);
      setStationBoardError('');
      try {
        const res = await fetch(
          `/api/find-train/station-board?station=${encodeURIComponent(clean)}&role=${encodeURIComponent(role)}`
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Unable to load live station board.');
        }
        setStationBoard(data);
        setStationQueryInput(`${data.station.name} (${data.station.code})`);
        saveRecentItem({
          type: 'station',
          label: `${data.station.code} Station`,
          query: data.station.code,
        });
      } catch (err: unknown) {
        setStationBoardError(err instanceof Error ? err.message : 'Unable to load station board.');
      } finally {
        setStationBoardLoading(false);
      }
    },
    [saveRecentItem]
  );

  const fetchNearbyByCoords = useCallback(
    async (lat: number, lng: number, label: string, autoLoadClosest = true) => {
      setGpsLoading(true);
      setGpsError('');
      try {
        const res = await fetch(`/api/find-train/nearby?lat=${lat}&lng=${lng}&limit=6`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Unable to detect nearby stations.');
        }
        const list: NearbyStationItem[] = data.nearestStations || [];
        setNearbyStations(list);
        setNearbyCoordsLabel(label);
        if (autoLoadClosest && list.length > 0) {
          await loadStationBoard(list[0].code, stationRoleFilter);
        }
      } catch (err: unknown) {
        setGpsError(err instanceof Error ? err.message : 'Unable to load nearby stations.');
      } finally {
        setGpsLoading(false);
      }
    },
    [loadStationBoard, stationRoleFilter]
  );

  const handleUseMyLocation = (fillBetweenFrom = false) => {
    setGpsError('');
    if (!navigator.geolocation) {
      setGpsError('Browser GPS is unavailable here. Choose a city hub below to simulate location search.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        if (fillBetweenFrom) {
          try {
            const res = await fetch(`/api/find-train/nearby?lat=${latitude}&lng=${longitude}&limit=4`);
            const data = await res.json();
            const closest: NearbyStationItem | undefined = data.nearestStations?.[0];
            if (closest) {
              setFromCode(closest.code);
              setFromInput(`${closest.name} (${closest.code})`);
              setNearbyStations(data.nearestStations || []);
              setNearbyCoordsLabel(`GPS (${closest.distanceKm} km from ${closest.code})`);
            }
          } catch {
            setBetweenError('Could not match your GPS position to a station.');
          } finally {
            setGpsLoading(false);
          }
        } else {
          await fetchNearbyByCoords(
            latitude,
            longitude,
            `GPS (${latitude.toFixed(2)}, ${longitude.toFixed(2)})`,
            true
          );
        }
      },
      () => {
        setGpsLoading(false);
        setGpsError(
          'Location permission was blocked or timed out. Select a city area below to find nearby trains instantly.'
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

  useEffect(() => {
    if (initialQuery && initialQuery.trim().length >= 2) {
      setActiveTab('track');
      setFindQuery(initialQuery);
      runFindMyTrain(initialQuery, 'today');
    } else {
      loadStationBoard('NDLS', 'ALL');
    }
  }, [initialQuery, runFindMyTrain, loadStationBoard]);

  const handleFindSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTrainSuggestOpen(false);
    runFindMyTrain(findQuery, findDay);
  };

  const handleStationBoardSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setStationSuggestOpen(false);
    loadStationBoard(stationQueryInput, stationRoleFilter);
  };

  const handleBetweenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolveBetweenInput = (raw: string, cachedCode: string) => {
      const paren = raw.match(/\(([A-Z]{2,5})\)/)?.[1];
      if (paren) return paren;
      const clean = raw.trim();
      const matched = stationSuggestions.find(
        (s) =>
          s.code.toUpperCase() === clean.toUpperCase() ||
          s.name.toLowerCase() === clean.toLowerCase() ||
          s.city.toLowerCase() === clean.toLowerCase()
      );
      if (matched) return matched.code;
      return cachedCode || clean;
    };
    const resolvedFrom = resolveBetweenInput(fromInput, fromCode);
    const resolvedTo = resolveBetweenInput(toInput, toCode);
    runBetweenSearch(resolvedFrom, resolvedTo);
  };

  const filtered = trains.filter((t) => {
    if (typeFilter !== 'ALL' && t.trainType !== typeFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.trainNumber.toLowerCase().includes(q) ||
      t.name.toLowerCase().includes(q) ||
      (t.sourceStation?.code || '').toLowerCase().includes(q) ||
      (t.destinationStation?.code || '').toLowerCase().includes(q)
    );
  });

  const formatDuration = (mins: number) => `${Math.floor(mins / 60)}h ${mins % 60}m`;

  const renderRunningDaysStrip = (operatingDays: string) => {
    const days = [
      { key: 'Sun', label: 'S' },
      { key: 'Mon', label: 'M' },
      { key: 'Tue', label: 'T' },
      { key: 'Wed', label: 'W' },
      { key: 'Thu', label: 'T' },
      { key: 'Fri', label: 'F' },
      { key: 'Sat', label: 'S' },
    ];
    const isDaily = operatingDays.toLowerCase().includes('daily');
    return (
      <div className="flex items-center gap-1" title={`${tCopy.runningDays}: ${operatingDays}`}>
        {days.map((d, idx) => {
          const runs = isDaily || operatingDays.toLowerCase().includes(d.key.toLowerCase());
          return (
            <span
              key={`${d.key}-${idx}`}
              className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                runs
                  ? 'bg-[#FF551A] text-white'
                  : 'bg-neutral-200 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-500'
              }`}
            >
              {d.label}
            </span>
          );
        })}
      </div>
    );
  };

  const renderVerticalJourneyTimeline = (stops: FindTrainStop[]) => (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 dark:border-neutral-800 dark:bg-[#16171A]">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-display text-sm font-bold text-neutral-950 dark:text-white">
          {tCopy.journeyTimeline}
        </h3>
        <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
          {stops.length} stations
        </span>
      </div>

      <div className="relative space-y-0">
        {stops.map((s, idx) => {
          const isCurrent = s.status === 'current';
          const isDeparted = s.status === 'departed';
          const isLast = idx === stops.length - 1;
          return (
            <div key={`${s.stationCode}-${s.stopNumber}-${idx}`} className="relative flex gap-4 pb-5 last:pb-0">
              {/* Vertical Rail Track Line & Node */}
              <div className="relative flex flex-col items-center">
                {!isLast && (
                  <div
                    className={`absolute top-6 bottom-0 w-0.5 ${
                      isDeparted ? 'bg-emerald-500' : 'bg-neutral-200 dark:bg-neutral-700'
                    }`}
                  />
                )}
                {isCurrent ? (
                  <div className="z-10 flex h-7 w-7 items-center justify-center rounded-full bg-[#FF551A] text-white shadow-md ring-4 ring-[#FF551A]/20">
                    <Train className="h-3.5 w-3.5" />
                  </div>
                ) : isDeparted ? (
                  <div className="z-10 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </div>
                ) : (
                  <div className="z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 border-neutral-300 bg-white dark:border-neutral-600 dark:bg-[#16171A]">
                    <span className="h-1.5 w-1.5 rounded-full bg-neutral-400" />
                  </div>
                )}
              </div>

              {/* Station Content Card */}
              <div
                className={`flex-1 rounded-xl border p-3 transition-colors ${
                  isCurrent
                    ? 'border-[#FF551A] bg-orange-50/70 dark:bg-[#FF551A]/10'
                    : 'border-neutral-100 bg-neutral-50/70 dark:border-neutral-800 dark:bg-[#1B1C20]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-neutral-950 dark:text-white">
                      {s.stationName}{' '}
                      {s.stationCode && (
                        <span className="font-mono text-[#FF551A]">({s.stationCode})</span>
                      )}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                      {s.distanceKm || '--'} · {s.platform || '--'} · Halt: {s.haltMinutes || '--'} · {s.day}
                    </p>
                  </div>

                  <div className="text-right font-mono text-xs tabular-nums">
                    <p className="font-bold text-neutral-950 dark:text-white">
                      {s.arrivalTime || '--'} / {s.departureTime || '--'}
                    </p>
                    <p
                      className={`text-[11px] font-semibold ${
                        isCurrent
                          ? 'text-[#FF551A]'
                          : isDeparted
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      {isCurrent
                        ? tCopy.currentLoc
                        : isDeparted
                          ? tCopy.crossed
                          : tCopy.upcoming}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-10">
      {/* WHERE IS MY TRAIN WORKSPACE PANEL */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-6 shadow-xs dark:border-neutral-800 dark:bg-[#16171A] sm:p-8">
        {/* Header + EN / हिंदी Language Toggle */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#FF551A]">
              <Navigation className="h-3.5 w-3.5" />
              {tCopy.badge}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-neutral-950 dark:text-white sm:text-3xl">
              {tCopy.heading}
            </h1>
            <p className="mt-1 max-w-2xl text-xs text-neutral-600 dark:text-neutral-400">
              {tCopy.sub}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Language Switcher EN / हिंदी */}
            <div className="flex rounded-full border border-neutral-200 bg-neutral-100 p-1 dark:border-neutral-800 dark:bg-[#1B1C20]">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  lang === 'en'
                    ? 'bg-[#FF551A] text-white'
                    : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-300'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('hi')}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  lang === 'hi'
                    ? 'bg-[#FF551A] text-white'
                    : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-300'
                }`}
              >
                हिंदी
              </button>
            </div>
          </div>
        </div>

        {/* Three Discovery Tabs: Station & Location (no train # needed), From -> To, Train No./Name */}
        <div className="mt-5 inline-flex flex-wrap gap-1 rounded-2xl bg-neutral-100 p-1 dark:bg-[#1B1C20]">
          <button
            type="button"
            onClick={() => setActiveTab('station')}
            className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'station'
                ? 'bg-[#FF551A] text-white shadow-xs'
                : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            {tCopy.tabStation}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('between')}
            className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'between'
                ? 'bg-[#FF551A] text-white shadow-xs'
                : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white'
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            {tCopy.tabBetween}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('track')}
            className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'track'
                ? 'bg-[#FF551A] text-white shadow-xs'
                : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white'
            }`}
          >
            <Train className="h-3.5 w-3.5" />
            {tCopy.tabTrack}
          </button>
        </div>

        {/* TAB 0: BY STATION / NEAR ME (NO TRAIN NUMBER REQUIRED) */}
        {activeTab === 'station' && (
          <div className="mt-5 space-y-5">
            <form onSubmit={handleStationBoardSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="relative md:col-span-6">
                <MapPin className="pointer-events-none absolute left-4 top-3.5 h-4 w-4 text-[#FF551A]" />
                <input
                  type="text"
                  required
                  value={stationQueryInput}
                  onFocus={() => {
                    setStationSuggestOpen(true);
                    loadSuggestions(stationQueryInput);
                  }}
                  onBlur={() => setTimeout(() => setStationSuggestOpen(false), 180)}
                  onChange={(e) => {
                    setStationQueryInput(e.target.value);
                    setStationSuggestOpen(true);
                    loadSuggestions(e.target.value);
                  }}
                  placeholder={tCopy.stationPlaceholder}
                  className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] py-3 pl-11 pr-10 text-sm font-medium text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                />
                {stationQueryInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setStationQueryInput('');
                      loadSuggestions('');
                    }}
                    aria-label="Clear station query"
                    className="absolute right-3 top-3 rounded-full p-1 text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700 dark:hover:bg-neutral-800"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}

                {stationSuggestOpen && stationSuggestions.length > 0 && (
                  <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-neutral-200 bg-white py-1 shadow-xl dark:border-neutral-800 dark:bg-[#1B1C20]">
                    {stationSuggestions.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setStationQueryInput(`${st.name} (${st.code})`);
                          setStationSuggestOpen(false);
                          loadStationBoard(st.code, stationRoleFilter);
                        }}
                        className="flex w-full items-center justify-between px-4 py-2 text-left text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      >
                        <div>
                          <span className="font-medium text-neutral-950 dark:text-white">{st.name}</span>
                          <span className="ml-2 text-[11px] text-neutral-500">{st.city}</span>
                        </div>
                        <span className="font-mono font-bold text-[#FF551A]">{st.code}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={stationBoardLoading}
                className="flex items-center justify-center gap-2 rounded-full bg-[#FF551A] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#E0430D] disabled:opacity-60 md:col-span-3 whitespace-nowrap shrink-0"
              >
                {stationBoardLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                {tCopy.stationBtn}
              </button>

              <button
                type="button"
                disabled={gpsLoading}
                onClick={() => handleUseMyLocation(false)}
                className="flex items-center justify-center gap-2 rounded-full border border-neutral-300 bg-white px-5 py-3 text-sm font-semibold text-neutral-900 transition-colors hover:border-[#FF551A] hover:text-[#FF551A] disabled:opacity-60 dark:border-neutral-700 dark:bg-[#0D0E10] dark:text-white md:col-span-3 whitespace-nowrap shrink-0"
              >
                {gpsLoading ? <Loader2 className="h-4 w-4 animate-spin text-[#FF551A]" /> : <LocateFixed className="h-4 w-4 text-[#FF551A]" />}
                {gpsLoading ? tCopy.locatingGps : tCopy.nearMeBtn}
              </button>
            </form>

            {/* Quick Station & City Location Area Selectors */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500 dark:text-neutral-400">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-medium text-neutral-700 dark:text-neutral-300">Stations:</span>
                {[
                  ['NDLS', 'New Delhi'],
                  ['MMCT', 'Mumbai Central'],
                  ['BRC', 'Vadodara'],
                  ['BPL', 'Bhopal'],
                  ['CNB', 'Kanpur'],
                  ['HWH', 'Howrah'],
                  ['SBC', 'Bengaluru'],
                ].map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setStationQueryInput(`${label} (${code})`);
                      loadStationBoard(code, stationRoleFilter);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      stationBoard?.station.code === code
                        ? 'border-[#FF551A] bg-[#FF551A]/10 text-[#FF551A]'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-[#FF551A] dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-neutral-300'
                    }`}
                  >
                    {label} ({code})
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-medium text-neutral-700 dark:text-neutral-300">Simulate Area:</span>
                {[
                  { label: 'Delhi NCR', lat: 28.6139, lng: 77.209 },
                  { label: 'Mumbai', lat: 19.0176, lng: 72.8562 },
                  { label: 'Gujarat', lat: 22.3072, lng: 73.1812 },
                  { label: 'South India', lat: 12.9716, lng: 77.5946 },
                ].map((hub) => (
                  <button
                    key={hub.label}
                    type="button"
                    onClick={() => fetchNearbyByCoords(hub.lat, hub.lng, `${hub.label} Area`, true)}
                    className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-[#FF551A] hover:text-[#FF551A] dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-neutral-300 whitespace-nowrap shrink-0"
                  >
                    Near {hub.label}
                  </button>
                ))}
              </div>
            </div>

            {gpsError && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                {gpsError}
              </div>
            )}

            {/* Nearest Railway Stations Strip (when GPS or area lookup ran) */}
            {nearbyStations.length > 0 && (
              <div className="space-y-2.5 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-[#0D0E10]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-neutral-950 dark:text-white">
                    <LocateFixed className="h-3.5 w-3.5 text-[#FF551A]" />
                    Nearest Railway Stations · {nearbyCoordsLabel}
                  </p>
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Click any station to inspect passing & departing trains
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {nearbyStations.map((ns) => (
                    <div
                      key={ns.id}
                      className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                        stationBoard?.station.code === ns.code
                          ? 'border-[#FF551A] bg-white dark:bg-[#16171A]'
                          : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#16171A]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-neutral-950 dark:text-white">
                            {ns.name} <span className="font-mono text-[#FF551A]">({ns.code})</span>
                          </p>
                          <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                            {ns.city}, {ns.state} · {ns.platforms} PF
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {ns.distanceKm} km
                        </span>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
                        <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                          {ns.trainCount} trains
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => loadStationBoard(ns.code, stationRoleFilter)}
                            className="rounded-lg bg-[#FF551A] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#E0430D] whitespace-nowrap"
                          >
                            View Trains
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFromCode(ns.code);
                              setFromInput(`${ns.name} (${ns.code})`);
                              setActiveTab('between');
                            }}
                            className="rounded-lg border border-neutral-200 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:border-[#FF551A] hover:text-[#FF551A] dark:border-neutral-700 dark:text-neutral-200 whitespace-nowrap"
                          >
                            From Here →
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {stationBoardError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                {stationBoardError}
              </div>
            )}

            {/* Live Station Board Results */}
            {stationBoard && (
              <div className="space-y-4 border-t border-neutral-200 pt-5 dark:border-neutral-800">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="font-mono font-bold text-[#FF551A]">{stationBoard.station.code}</span>
                      <span>·</span>
                      <span>{stationBoard.station.city}, {stationBoard.station.state}</span>
                      <span>·</span>
                      <span>Zone {stationBoard.station.zone}</span>
                      <span>·</span>
                      <span className="tabular-nums">{stationBoard.station.platforms} Platforms</span>
                    </div>
                    <h2 className="mt-1 font-display text-xl font-bold text-neutral-950 dark:text-white">
                      Live Station Board · {stationBoard.station.name}
                    </h2>
                  </div>

                  {/* Role Filter Segmented Buttons */}
                  <div className="flex flex-wrap items-center gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-[#0D0E10]">
                    {(
                      [
                        ['ALL', 'All Trains'],
                        ['ORIGIN', 'Departing'],
                        ['PASSING', 'Halting'],
                        ['TERMINATING', 'Terminating'],
                      ] as const
                    ).map(([roleKey, roleLabel]) => (
                      <button
                        key={roleKey}
                        type="button"
                        onClick={() => {
                          setStationRoleFilter(roleKey);
                          loadStationBoard(stationBoard.station.code, roleKey);
                        }}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          stationRoleFilter === roleKey
                            ? 'bg-white text-neutral-950 shadow-xs dark:bg-[#16171A] dark:text-white'
                            : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        {roleLabel}
                      </button>
                    ))}
                  </div>
                </div>

                {stationBoardLoading ? (
                  <div className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    Loading arrivals and departures at {stationBoard.station.name}...
                  </div>
                ) : stationBoard.trains.length === 0 ? (
                  <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-6 text-center text-xs text-neutral-600 dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-neutral-400">
                    No demonstration trains match this filter at {stationBoard.station.name}. Try switching to "All Trains" or opening real-world live arrivals below.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#0D0E10]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-neutral-50 text-neutral-600 dark:bg-[#16171A] dark:text-neutral-300">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Train &amp; Corridor</th>
                          <th className="px-4 py-3 font-semibold">Stop Type</th>
                          <th className="px-4 py-3 font-semibold">Arr / Dep</th>
                          <th className="px-4 py-3 font-semibold">PF &amp; Halt</th>
                          <th className="px-4 py-3 font-semibold">Live Status</th>
                          <th className="px-4 py-3 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                        {stationBoard.trains.map((stTrain) => (
                          <tr key={stTrain.id} className="hover:bg-neutral-50/70 dark:hover:bg-[#16171A]/70">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-neutral-950 dark:text-white">
                                <span className="font-mono text-[#FF551A]">{stTrain.trainNumber}</span> · {stTrain.name}
                              </p>
                              <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                {stTrain.origin?.code} ({stTrain.origin?.city}) → {stTrain.finalDestination?.code} ({stTrain.finalDestination?.city}) · {stTrain.classes.join(', ')}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-medium text-neutral-700 dark:text-neutral-300">
                              {stTrain.role === 'ORIGIN'
                                ? 'Originating'
                                : stTrain.role === 'TERMINATING'
                                  ? 'Terminating'
                                  : 'Halting / Passing'}
                            </td>
                            <td className="px-4 py-3 font-mono font-bold tabular-nums text-neutral-950 dark:text-white">
                              {stTrain.role === 'ORIGIN'
                                ? `Dep ${stTrain.departureTime}`
                                : stTrain.role === 'TERMINATING'
                                  ? `Arr ${stTrain.arrivalTime}`
                                  : `${stTrain.arrivalTime} / ${stTrain.departureTime}`}
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                              PF {stTrain.platformNumber} · {stTrain.haltMinutes > 0 ? `${stTrain.haltMinutes}m halt` : 'End'}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`font-semibold ${
                                  stTrain.liveStatus.status === 'On Time'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {stTrain.liveStatus.status}
                                {stTrain.liveStatus.delayMinutes > 0 ? ` (+${stTrain.liveStatus.delayMinutes}m)` : ''}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveTab('track');
                                    setFindQuery(stTrain.trainNumber);
                                    runFindMyTrain(stTrain.trainNumber, findDay);
                                  }}
                                  className="rounded-lg bg-[#FF551A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#E0430D] whitespace-nowrap"
                                >
                                  Track Live
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onViewTrainDetails(stTrain.id)}
                                  className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:border-[#FF551A] hover:text-[#FF551A] dark:border-neutral-700 dark:text-neutral-200 whitespace-nowrap"
                                >
                                  Book / Seats
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* External Live Station Portal Links */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {stationBoard.externalLinks.map((link) => (
                    <a
                      key={link.url}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 transition-colors hover:border-[#FF551A] dark:border-neutral-800 dark:bg-[#0D0E10]"
                    >
                      <div>
                        <p className="text-xs font-bold text-neutral-950 dark:text-white">{link.label}</p>
                        <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                          {link.description}
                        </p>
                      </div>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#FF551A]" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 1: TRACK TRAIN */}
        {activeTab === 'track' && (
          <form onSubmit={handleFindSubmit} className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="relative md:col-span-6">
              <Search className="pointer-events-none absolute left-4 top-3.5 h-4 w-4 text-neutral-400" />
              <input
                type="text"
                required
                value={findQuery}
                onFocus={() => {
                  setTrainSuggestOpen(true);
                  loadSuggestions(findQuery);
                }}
                onBlur={() => setTimeout(() => setTrainSuggestOpen(false), 180)}
                onChange={(e) => {
                  setFindQuery(e.target.value);
                  setTrainSuggestOpen(true);
                  loadSuggestions(e.target.value);
                }}
                placeholder={tCopy.trackPlaceholder}
                className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] py-3 pl-11 pr-10 text-sm font-medium text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
              />
              {findQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setFindQuery('');
                    loadSuggestions('');
                  }}
                  aria-label="Clear train query"
                  className="absolute right-3 top-3 rounded-full p-1 text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700 dark:hover:bg-neutral-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {trainSuggestOpen && trainSuggestions.length > 0 && (
                <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-neutral-200 bg-white py-1 shadow-xl dark:border-neutral-800 dark:bg-[#1B1C20]">
                  {trainSuggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setFindQuery(item.trainNumber);
                        setTrainSuggestOpen(false);
                        runFindMyTrain(item.trainNumber, findDay);
                      }}
                      className="flex w-full items-center justify-between px-4 py-2 text-left text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    >
                      <span className="font-medium text-neutral-950 dark:text-white">
                        {item.name}
                      </span>
                      <span className="font-mono font-bold text-[#FF551A]">
                        {item.trainNumber}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex rounded-xl border border-neutral-200 bg-[#F6F6F7] p-1 md:col-span-3 dark:border-neutral-800 dark:bg-[#0D0E10]">
              {(
                [
                  ['yesterday', tCopy.yesterday],
                  ['today', tCopy.today],
                  ['tomorrow', tCopy.tomorrow],
                ] as const
              ).map(([d, label]) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setFindDay(d)}
                  className={`flex-1 rounded-lg px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    findDay === d
                      ? 'bg-[#FF551A] text-white'
                      : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={findLoading}
              className="flex items-center justify-center gap-2 rounded-full bg-[#FF551A] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#E0430D] disabled:opacity-60 md:col-span-3"
            >
              {findLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
              {findLoading ? tCopy.locating : tCopy.trackBtn}
            </button>
          </form>
        )}

        {/* TAB 2: FIND TRAINS BETWEEN STATIONS */}
        {activeTab === 'between' && (
          <form onSubmit={handleBetweenSubmit} className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12 items-center">
            <div className="relative md:col-span-4">
              <MapPin className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-neutral-400" />
              <input
                type="text"
                required
                value={fromInput}
                onFocus={() => {
                  setFromSuggestOpen(true);
                  loadSuggestions(fromInput);
                }}
                onBlur={() => setTimeout(() => setFromSuggestOpen(false), 180)}
                onChange={(e) => {
                  setFromInput(e.target.value);
                  setFromCode('');
                  setFromSuggestOpen(true);
                  loadSuggestions(e.target.value);
                }}
                placeholder={tCopy.fromPlaceholder}
                className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] py-3 pl-10 pr-20 text-sm font-medium text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
              />
              <button
                type="button"
                onClick={() => handleUseMyLocation(true)}
                title="Use my current location as departure station"
                aria-label="Detect nearest departure station"
                className="absolute right-8 top-2.5 rounded-lg p-1.5 text-[#FF551A] hover:bg-neutral-200 dark:hover:bg-neutral-800"
              >
                <LocateFixed className="h-3.5 w-3.5" />
              </button>
              {fromInput && (
                <button
                  type="button"
                  onClick={() => {
                    setFromInput('');
                    setFromCode('');
                    loadSuggestions('');
                  }}
                  aria-label="Clear departure station"
                  className="absolute right-2 top-2.5 rounded-full p-1 text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              {fromSuggestOpen && stationSuggestions.length > 0 && (
                <div className="absolute z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-neutral-200 bg-white py-1 shadow-xl dark:border-neutral-800 dark:bg-[#1B1C20]">
                  {stationSuggestions.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setFromCode(st.code);
                        setFromInput(`${st.name} (${st.code})`);
                        setFromSuggestOpen(false);
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    >
                      <span className="font-medium text-neutral-950 dark:text-white">{st.name}</span>
                      <span className="font-mono font-bold text-[#FF551A]">{st.code}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-center md:col-span-1">
              <button
                type="button"
                onClick={() => {
                  const tmpIn = fromInput;
                  const tmpCode = fromCode;
                  setFromInput(toInput);
                  setFromCode(toCode);
                  setToInput(tmpIn);
                  setToCode(tmpCode);
                }}
                aria-label="Swap stations"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FF551A] text-white transition-transform hover:scale-105 hover:bg-[#E0430D]"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>
            </div>

            <div className="relative md:col-span-4">
              <MapPin className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#FF551A]" />
              <input
                type="text"
                required
                value={toInput}
                onFocus={() => {
                  setToSuggestOpen(true);
                  loadSuggestions(toInput);
                }}
                onBlur={() => setTimeout(() => setToSuggestOpen(false), 180)}
                onChange={(e) => {
                  setToInput(e.target.value);
                  setToCode('');
                  setToSuggestOpen(true);
                  loadSuggestions(e.target.value);
                }}
                placeholder={tCopy.toPlaceholder}
                className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] py-3 pl-10 pr-9 text-sm font-medium text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
              />
              {toInput && (
                <button
                  type="button"
                  onClick={() => {
                    setToInput('');
                    setToCode('');
                    loadSuggestions('');
                  }}
                  aria-label="Clear destination station"
                  className="absolute right-2.5 top-3 rounded-full p-1 text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              {toSuggestOpen && stationSuggestions.length > 0 && (
                <div className="absolute z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-neutral-200 bg-white py-1 shadow-xl dark:border-neutral-800 dark:bg-[#1B1C20]">
                  {stationSuggestions.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setToCode(st.code);
                        setToInput(`${st.name} (${st.code})`);
                        setToSuggestOpen(false);
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    >
                      <span className="font-medium text-neutral-950 dark:text-white">{st.name}</span>
                      <span className="font-mono font-bold text-[#FF551A]">{st.code}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={betweenLoading}
              className="flex items-center justify-center gap-2 rounded-full bg-[#FF551A] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#E0430D] disabled:opacity-60 md:col-span-3"
            >
              {betweenLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              {betweenLoading ? tCopy.searchingBetween : tCopy.searchBetweenBtn}
            </button>
          </form>
        )}

        {/* Quick Live Suggestions + Recent Searches Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500 dark:text-neutral-400">
          {activeTab !== 'station' ? (
            <div className="flex flex-wrap items-center gap-2">
              <span>{activeTab === 'between' ? 'Popular Corridors:' : 'Popular Trains:'}</span>
              {activeTab === 'between'
                ? [
                    { f: 'NDLS', t: 'MMCT', label: 'Delhi → Mumbai' },
                    { f: 'MMCT', t: 'ADI', label: 'Mumbai → Ahmedabad' },
                    { f: 'NDLS', t: 'HWH', label: 'Delhi → Howrah' },
                    { f: 'CSMT', t: 'PUNE', label: 'Mumbai → Pune' },
                  ].map((c) => (
                    <button
                      key={`${c.f}-${c.t}`}
                      type="button"
                      onClick={() => {
                        setFromCode(c.f);
                        setToCode(c.t);
                        setFromInput(c.f);
                        setToInput(c.t);
                        runBetweenSearch(c.f, c.t);
                      }}
                      className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-neutral-800 transition-colors hover:border-[#FF551A] hover:text-[#FF551A] dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-neutral-200"
                    >
                      {c.label}
                    </button>
                  ))
                : [
                    ['12951', '12951 Mumbai Rajdhani'],
                    ['12952', '12952 Western Rajdhani'],
                    ['12302', '12302 Howrah Rajdhani'],
                    ['20902', '20902 Vande Bharat'],
                  ].map(([num, label]) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => {
                        setActiveTab('track');
                        setFindQuery(num);
                        runFindMyTrain(num, findDay);
                      }}
                      className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-neutral-800 transition-colors hover:border-[#FF551A] hover:text-[#FF551A] dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-neutral-200"
                    >
                      {label}
                    </button>
                  ))}
            </div>
          ) : (
            <div />
          )}

          {recentItems.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-medium">
                <History className="h-3.5 w-3.5 text-[#FF551A]" />
                {tCopy.recentTitle}:
              </span>
              {recentItems.map((r) => (
                <button
                  key={`${r.type}-${r.label}`}
                  type="button"
                  onClick={() => {
                    if (r.type === 'station') {
                      setActiveTab('station');
                      loadStationBoard(r.query, stationRoleFilter);
                    } else if (r.type === 'train') {
                      setActiveTab('track');
                      setFindQuery(r.query);
                      runFindMyTrain(r.query, findDay);
                    } else if (r.from && r.to) {
                      setActiveTab('between');
                      setFromCode(r.from);
                      setToCode(r.to);
                      setFromInput(r.from);
                      setToInput(r.to);
                      runBetweenSearch(r.from, r.to);
                    }
                  }}
                  className="rounded-lg bg-[#FF551A]/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#FF551A] hover:bg-[#FF551A] hover:text-white"
                >
                  {r.label}
                </button>
              ))}
              <button
                type="button"
                onClick={clearRecentItems}
                className="text-[11px] font-semibold text-neutral-500 hover:text-red-600"
              >
                {tCopy.clear}
              </button>
            </div>
          )}
        </div>

        {/* BETWEEN STATIONS RESULTS */}
        {activeTab === 'between' && betweenError && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
            {betweenError}
          </div>
        )}

        {activeTab === 'between' && betweenResults && (
          <div className="mt-6 space-y-4 border-t border-neutral-200 pt-6 dark:border-neutral-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
                  Trains Between {betweenResults.fromName || betweenResults.from} ({betweenResults.from}) →{' '}
                  {betweenResults.toName || betweenResults.to} ({betweenResults.to})
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {betweenResults.trains.length} corridor trains in RailVista database
                </p>
              </div>
              <a
                href={betweenResults.externalBetweenUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#FF551A] px-4 py-2 text-xs font-semibold text-[#FF551A] transition-colors hover:bg-[#FF551A] hover:text-white"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open {betweenResults.from} → {betweenResults.to} on WhereIsMyTrain.org.in
              </a>
            </div>

            {betweenResults.trains.length === 0 ? (
              <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-6 text-center text-xs text-neutral-600 dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-neutral-300">
                No direct demonstration train in local database for this pair. Click the WhereIsMyTrain.org.in link above to view all live Indian Railways trains on this corridor.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {betweenResults.trains.map((bt) => (
                  <div
                    key={bt.id}
                    className="rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-[#1B1C20]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-[#FF551A]">
                          {bt.trainNumber} · {bt.trainType}
                        </p>
                        <h3 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                          {bt.name}
                        </h3>
                      </div>
                      {renderRunningDaysStrip(bt.operatingDays)}
                    </div>

                    <div className="mt-3 flex items-center justify-between border-y border-neutral-200 py-2.5 font-mono text-xs dark:border-neutral-700">
                      <div>
                        <p className="text-base font-bold text-neutral-950 dark:text-white">{bt.departureTime}</p>
                        <p className="text-neutral-500">{bt.fromStation.code}</p>
                      </div>
                      <div className="text-center text-[11px] text-neutral-500">
                        <p>{formatDuration(bt.durationMinutes)}</p>
                        <p>{bt.distanceKm} km</p>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-bold text-neutral-950 dark:text-white">{bt.arrivalTime}</p>
                        <p className="text-neutral-500">{bt.toStation.code}</p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-neutral-600 dark:text-neutral-300">
                        Classes: {bt.classes.join(', ')}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('track');
                            setFindQuery(bt.trainNumber);
                            runFindMyTrain(bt.trainNumber, findDay);
                          }}
                          className="rounded-full bg-[#FF551A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#E0430D]"
                        >
                          {tCopy.journeyTimeline}
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewTrainDetails(bt.id)}
                          className="rounded-full border border-neutral-300 px-3.5 py-1.5 text-xs font-semibold text-neutral-800 hover:border-[#FF551A] dark:border-neutral-700 dark:text-neutral-200"
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TRACK TRAIN ERROR & RESULTS */}
        {activeTab === 'track' && findError && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
            {findError}
          </div>
        )}

        {activeTab === 'track' && findResult && (
          <div className="mt-6 space-y-6 border-t border-neutral-200 pt-6 dark:border-neutral-800">
            {findResult.liveError && (
              <div
                className={`rounded-xl border px-4 py-3 text-xs ${
                  findResult.simulationMatches.length > 0
                    ? 'border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-neutral-300'
                    : 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200'
                }`}
              >
                {findResult.liveError}
              </div>
            )}

            {/* Live Web Search Result */}
            {findResult.liveLookup && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-[#0D0E10] p-5 text-white">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
                        <span className="font-mono font-bold text-[#FF551A]">
                          {findResult.liveLookup.trainNumber || findResult.query}
                        </span>
                        <span>·</span>
                        <span>{findResult.liveLookup.trainType || 'Express'}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                          <Globe className="h-3 w-3" />
                          Live Search Grounded ({findResult.journeyDate})
                        </span>
                      </div>
                      <h2 className="mt-1 font-display text-xl font-bold text-white">
                        {findResult.liveLookup.trainName || `Train ${findResult.query}`}
                      </h2>
                      <p className="mt-1 text-xs text-neutral-300">
                        {findResult.liveLookup.source || 'Origin'} →{' '}
                        {findResult.liveLookup.destination || 'Destination'}
                      </p>
                      {findResult.liveLookup.runningDays && (
                        <div className="mt-2.5 flex items-center gap-2">
                          <span className="text-[11px] text-neutral-400">{tCopy.runningDays}:</span>
                          {renderRunningDaysStrip(findResult.liveLookup.runningDays)}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-neutral-800 bg-[#16171A] px-4 py-3 text-right">
                      <p className="text-[11px] text-neutral-400">Live Status &amp; Location</p>
                      <p className="mt-0.5 font-display text-sm font-bold text-[#FF551A]">
                        {findResult.liveLookup.liveStatus?.currentLocation || 'Check official link'}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-emerald-400">
                        {findResult.liveLookup.liveStatus?.statusText || 'Scheduled'}
                        {findResult.liveLookup.liveStatus?.nextStation
                          ? ` · Next: ${findResult.liveLookup.liveStatus.nextStation}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  {findResult.liveLookup.summary && (
                    <p className="mt-3 border-t border-neutral-800 pt-3 text-xs leading-relaxed text-neutral-300">
                      {findResult.liveLookup.summary}
                    </p>
                  )}
                </div>

                {findResult.liveLookup.stops && findResult.liveLookup.stops.length > 0 && (
                  renderVerticalJourneyTimeline(findResult.liveLookup.stops)
                )}

                {findResult.sources && findResult.sources.length > 0 && (
                  <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-[#1B1C20]">
                    <p className="mb-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                      Verified Web Sources
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {findResult.sources.map((src) => (
                        <a
                          key={src.uri}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-3 py-1 text-[11px] font-medium text-neutral-700 hover:border-[#FF551A] hover:text-[#FF551A] dark:border-neutral-700 dark:bg-[#16171A] dark:text-neutral-200"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span className="max-w-[240px] truncate">{src.title}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {!findResult.liveLookup && findResult.liveRawText && (
              <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-5 text-xs leading-relaxed text-neutral-800 whitespace-pre-wrap dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-neutral-200">
                {findResult.liveRawText}
              </div>
            )}

            {/* Matching Simulation Database Trains with Vertical Journey Timeline + Coach Position */}
            {findResult.simulationMatches && findResult.simulationMatches.length > 0 && (
              <div className="space-y-4">
                {findResult.simulationMatches.map((sim) => (
                  <div key={sim.id} className="space-y-4">
                    <div className="rounded-2xl bg-[#0D0E10] p-5 text-white">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <p className="font-mono text-xs font-bold text-[#FF551A]">
                            {sim.trainNumber} · {sim.trainType} (Simulation DB)
                          </p>
                          <h3 className="mt-0.5 font-display text-xl font-bold text-white">
                            {sim.name}
                          </h3>
                          <p className="mt-1 text-xs text-neutral-300">
                            {sim.source} ({sim.sourceCode}) {sim.departureTime} → {sim.destination} ({sim.destinationCode}) {sim.arrivalTime} · {sim.distanceKm} km
                          </p>
                          <div className="mt-2.5 flex items-center gap-2">
                            <span className="text-[11px] text-neutral-400">{tCopy.runningDays}:</span>
                            {renderRunningDaysStrip(sim.operatingDays)}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-2">
                          <div className="rounded-xl border border-neutral-800 bg-[#16171A] px-4 py-2.5 text-right">
                            <p className="text-[11px] text-neutral-400">Simulated Live Position</p>
                            <p className="font-mono text-sm font-bold text-[#FF551A]">
                              Near {sim.liveStatus.currentStationCode} · {sim.liveStatus.status}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onViewTrainDetails(sim.id)}
                            className="rounded-full bg-[#FF551A] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E0430D]"
                          >
                            Open Route Map &amp; Book Seats
                          </button>
                        </div>
                      </div>

                      {/* Coach Position / Rake Composition Strip */}
                      {sim.coachComposition && sim.coachComposition.length > 0 && (
                        <div className="mt-4 border-t border-neutral-800 pt-3">
                          <p className="mb-2 text-[11px] font-semibold text-neutral-400">
                            {tCopy.coachPosition}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {sim.coachComposition.map((c, idx) => (
                              <span
                                key={`${c}-${idx}`}
                                className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-bold ${
                                  c === 'ENG'
                                    ? 'bg-[#FF551A] text-white'
                                    : 'border border-neutral-700 bg-[#16171A] text-neutral-200'
                                }`}
                              >
                                {c}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {sim.stops.length > 0 && renderVerticalJourneyTimeline(sim.stops)}
                  </div>
                ))}
              </div>
            )}

            {/* Direct WhereIsMyTrain.org.in & Official Portal Deep Links */}
            <div>
              <p className="mb-2.5 text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                {tCopy.portalsTitle}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {findResult.portalLinks.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-start justify-between gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-4 transition-colors hover:border-[#FF551A] dark:border-neutral-800 dark:bg-[#1B1C20] dark:hover:border-[#FF551A]"
                  >
                    <div>
                      <p className="text-xs font-bold text-neutral-950 dark:text-white">{link.label}</p>
                      <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                        {link.description}
                      </p>
                    </div>
                    <ExternalLink className="h-4 w-4 shrink-0 text-[#FF551A]" />
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* DEMONSTRATION CORRIDOR TIMETABLE */}
      <section>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-neutral-200 pb-5 dark:border-neutral-800">
          <div>
            <p className="text-xs font-semibold text-[#FF551A]">
              Demonstration Timetable &amp; Simulated Live Running Status
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-neutral-950 dark:text-white">
              RailVista Corridor Timetable
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-neutral-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter # or station code..."
                className="rounded-xl border border-neutral-200 bg-white py-2 pl-9 pr-3.5 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#16171A] dark:text-white"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#16171A] dark:text-white"
            >
              <option value="ALL">All Train Types</option>
              <option value="Rajdhani">Rajdhani</option>
              <option value="Shatabdi">Shatabdi</option>
              <option value="Vande Bharat">Vande Bharat</option>
              <option value="Superfast">Superfast</option>
              <option value="Express">Express</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-neutral-500 dark:text-neutral-400">
            Loading train timetable...
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#16171A]">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 text-neutral-600 dark:bg-[#1B1C20] dark:text-neutral-300">
                <tr>
                  <th className="px-4 py-3.5 font-semibold">Train</th>
                  <th className="px-4 py-3.5 font-semibold">Route</th>
                  <th className="px-4 py-3.5 font-semibold">Timings</th>
                  <th className="px-4 py-3.5 font-semibold">Classes</th>
                  <th className="px-4 py-3.5 font-semibold">Simulated Live Status</th>
                  <th className="px-4 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-neutral-50/70 dark:hover:bg-[#1B1C20]/60">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <Train className="h-4 w-4 text-[#FF551A] shrink-0" />
                        <div>
                          <p className="font-semibold text-neutral-950 dark:text-white">{t.name}</p>
                          <p className="font-mono text-neutral-500 dark:text-neutral-400">
                            {t.trainNumber} · {t.trainType}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-mono font-semibold text-neutral-950 dark:text-white">
                        {t.sourceStation?.code} → {t.destinationStation?.code}
                      </p>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        {t.sourceStation?.city} to {t.destinationStation?.city}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums">
                      <p className="text-neutral-950 dark:text-white">
                        {t.departureTime} – {t.arrivalTime}
                      </p>
                      <p className="flex items-center gap-1 text-neutral-500 dark:text-neutral-400">
                        <Clock className="h-3 w-3" />
                        {formatDuration(t.durationMinutes)} · {t.distanceKm} km
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-mono font-semibold text-neutral-700 dark:text-neutral-300">
                      {t.classes.join(', ')}
                    </td>
                    <td className="px-4 py-3.5">
                      <p
                        className={`font-semibold ${
                          t.liveStatus.status === 'On Time'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {t.liveStatus.status}
                        {t.liveStatus.delayMinutes > 0 ? ` (+${t.liveStatus.delayMinutes}m)` : ''}
                      </p>
                      <p className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                        Near: {t.liveStatus.currentStationCode || t.sourceStation?.code}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('track');
                            setFindQuery(t.trainNumber);
                            runFindMyTrain(t.trainNumber, findDay);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="rounded-full bg-[#FF551A]/10 px-3 py-1.5 font-semibold text-[#FF551A] transition-colors hover:bg-[#FF551A] hover:text-white whitespace-nowrap"
                        >
                          Track Live
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewTrainDetails(t.id)}
                          className="rounded-full border border-neutral-200 px-3.5 py-1.5 font-semibold text-neutral-800 transition-colors hover:border-[#FF551A] hover:text-[#FF551A] dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-[#FF551A] dark:hover:text-[#FF551A] whitespace-nowrap"
                        >
                          Timeline &amp; Map
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
