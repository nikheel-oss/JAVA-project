import React, { useMemo, useState } from 'react';
import { ArrowLeft, Clock, Filter, Info, SlidersHorizontal, Train } from 'lucide-react';
import type { TrainSearchResult } from '../types';
import type { SearchQueryParams } from './HomeView';

interface SearchResultsViewProps {
  query: SearchQueryParams;
  results: TrainSearchResult[];
  loading: boolean;
  error: string;
  onBack: () => void;
  onViewTrainDetails: (trainId: number) => void;
  onSelectTrainClass: (train: TrainSearchResult, travelClass: string) => void;
}

type SortKey = 'departure' | 'duration' | 'fare' | 'availability';

export const SearchResultsView: React.FC<SearchResultsViewProps> = ({
  query,
  results,
  loading,
  error,
  onBack,
  onViewTrainDetails,
  onSelectTrainClass,
}) => {
  const [depWindow, setDepWindow] = useState<'ALL' | 'MORNING' | 'AFTERNOON' | 'EVENING' | 'NIGHT'>('ALL');
  const [arrWindow, setArrWindow] = useState<'ALL' | 'MORNING' | 'AFTERNOON' | 'EVENING' | 'NIGHT'>('ALL');
  const [trainType, setTrainType] = useState('ALL');
  const [classFilter, setClassFilter] = useState(query.travelClass || 'ALL');
  const [maxFare, setMaxFare] = useState(10000);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('departure');

  const inTimeWindow = (hhmm: string, win: string) => {
    if (win === 'ALL') return true;
    const hour = parseInt(hhmm.split(':')[0] || '0', 10);
    if (win === 'MORNING') return hour >= 5 && hour < 12;
    if (win === 'AFTERNOON') return hour >= 12 && hour < 17;
    if (win === 'EVENING') return hour >= 17 && hour < 21;
    return hour >= 21 || hour < 5;
  };

  const filteredAndSorted = useMemo(() => {
    const filtered = results.filter((t) => {
      if (!inTimeWindow(t.departureTime, depWindow)) return false;
      if (!inTimeWindow(t.arrivalTime, arrWindow)) return false;
      if (trainType !== 'ALL' && t.trainType !== trainType) return false;

      const matchingClasses = t.classes.filter((c) => {
        if (classFilter !== 'ALL' && c.travelClass !== classFilter) return false;
        if (c.totalFare > maxFare) return false;
        if (onlyAvailable && c.availableSeats < query.passengers) return false;
        return true;
      });

      return matchingClasses.length > 0;
    });

    const getMinFare = (t: TrainSearchResult) => {
      const relevant = classFilter === 'ALL' ? t.classes : t.classes.filter((c) => c.travelClass === classFilter);
      return Math.min(...relevant.map((c) => c.totalFare), 999999);
    };

    const getMaxAvail = (t: TrainSearchResult) => {
      const relevant = classFilter === 'ALL' ? t.classes : t.classes.filter((c) => c.travelClass === classFilter);
      return Math.max(...relevant.map((c) => c.availableSeats), 0);
    };

    return [...filtered].sort((a, b) => {
      if (sortBy === 'departure') return a.departureTime.localeCompare(b.departureTime);
      if (sortBy === 'duration') return a.durationMinutes - b.durationMinutes;
      if (sortBy === 'fare') return getMinFare(a) - getMinFare(b);
      return getMaxAvail(b) - getMaxAvail(a);
    });
  }, [results, depWindow, arrWindow, trainType, classFilter, maxFare, onlyAvailable, sortBy, query.passengers]);

  const formatDuration = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m`;
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Top Journey Summary Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 pb-5 dark:border-neutral-800">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#FF551A] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Modify Search
          </button>
          <h1 className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
            <span className="font-mono">{query.from}</span> → <span className="font-mono">{query.to}</span>
          </h1>
          <p className="mt-1 font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
            Date: {query.date} · Travelers: {query.passengers} · {filteredAndSorted.length} trains matching
          </p>
        </div>

        {/* Sort Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Sort by:
          </span>
          {(
            [
              ['departure', 'Earliest'],
              ['duration', 'Fastest'],
              ['fare', 'Lowest Fare'],
              ['availability', 'Most Seats'],
            ] as [SortKey, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSortBy(key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                sortBy === key
                  ? 'bg-[#FF551A] text-white'
                  : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-[#16171A] dark:text-neutral-300 dark:hover:bg-neutral-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Filter Sidebar */}
        <aside className="lg:col-span-3 space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 h-fit dark:border-neutral-800 dark:bg-[#16171A]">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-3 dark:border-neutral-800">
            <span className="flex items-center gap-2 font-display text-sm font-bold text-neutral-950 dark:text-white">
              <Filter className="h-4 w-4 text-[#FF551A]" />
              Filters
            </span>
            <button
              type="button"
              onClick={() => {
                setDepWindow('ALL');
                setArrWindow('ALL');
                setTrainType('ALL');
                setClassFilter('ALL');
                setMaxFare(10000);
                setOnlyAvailable(false);
              }}
              className="text-xs font-semibold text-[#FF551A] hover:underline"
            >
              Reset
            </button>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Departure Time
            </label>
            <select
              value={depWindow}
              onChange={(e) => setDepWindow(e.target.value as typeof depWindow)}
              className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
            >
              <option value="ALL">Any Time</option>
              <option value="MORNING">Morning (05:00 – 11:59)</option>
              <option value="AFTERNOON">Afternoon (12:00 – 16:59)</option>
              <option value="EVENING">Evening (17:00 – 20:59)</option>
              <option value="NIGHT">Night (21:00 – 04:59)</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Arrival Time
            </label>
            <select
              value={arrWindow}
              onChange={(e) => setArrWindow(e.target.value as typeof arrWindow)}
              className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
            >
              <option value="ALL">Any Time</option>
              <option value="MORNING">Morning (05:00 – 11:59)</option>
              <option value="AFTERNOON">Afternoon (12:00 – 16:59)</option>
              <option value="EVENING">Evening (17:00 – 20:59)</option>
              <option value="NIGHT">Night (21:00 – 04:59)</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Train Type
            </label>
            <select
              value={trainType}
              onChange={(e) => setTrainType(e.target.value)}
              className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
            >
              <option value="ALL">All Types</option>
              <option value="Rajdhani">Rajdhani</option>
              <option value="Shatabdi">Shatabdi</option>
              <option value="Vande Bharat">Vande Bharat</option>
              <option value="Superfast">Superfast</option>
              <option value="Express">Express</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Travel Class
            </label>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
            >
              <option value="ALL">All Classes</option>
              <option value="1A">1A · AC First Class</option>
              <option value="2A">2A · AC 2 Tier</option>
              <option value="3A">3A · AC 3 Tier</option>
              <option value="CC">CC · AC Chair Car</option>
              <option value="SL">SL · Sleeper</option>
            </select>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-neutral-700 dark:text-neutral-300">Max Fare</span>
              <span className="font-mono font-bold tabular-nums text-[#FF551A]">
                ₹{maxFare}
              </span>
            </div>
            <input
              type="range"
              min={300}
              max={15000}
              step={200}
              value={maxFare}
              onChange={(e) => setMaxFare(Number(e.target.value))}
              className="w-full accent-[#FF551A]"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => setOnlyAvailable(e.target.checked)}
              className="rounded border-neutral-300 accent-[#FF551A]"
            />
            Confirmed seats available only
          </label>
        </aside>

        {/* Results Column */}
        <div className="lg:col-span-9 space-y-4">
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-44 animate-pulse rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-[#16171A]"
                />
              ))}
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </div>
          ) : filteredAndSorted.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 bg-white p-10 text-center dark:border-neutral-800 dark:bg-[#16171A]">
              <Train className="mx-auto h-10 w-10 text-neutral-400" />
              <h2 className="mt-3 font-display text-lg font-bold text-neutral-950 dark:text-white">
                No matching trains found
              </h2>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Try adjusting your filters or searching a major hub pair like NDLS → MMCT, NDLS → HWH, or PUNE → CSMT.
              </p>
              <button
                type="button"
                onClick={onBack}
                className="mt-5 rounded-full bg-[#FF551A] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#E0430D]"
              >
                New Search
              </button>
            </div>
          ) : (
            filteredAndSorted.map((train) => (
              <article
                key={train.id}
                className="rounded-2xl border border-neutral-200 bg-white p-5 transition-colors hover:border-[#FF551A]/60 dark:border-neutral-800 dark:bg-[#16171A] dark:hover:border-[#FF551A]/60"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="font-mono font-bold text-[#FF551A]">
                        {train.trainNumber}
                      </span>
                      <span>·</span>
                      <span>{train.trainType}</span>
                      <span>·</span>
                      <span
                        className={
                          train.liveStatus.status === 'On Time'
                            ? 'font-medium text-emerald-700 dark:text-emerald-400'
                            : 'font-medium text-amber-700 dark:text-amber-400'
                        }
                      >
                        Simulated Live: {train.liveStatus.status}
                        {train.liveStatus.delayMinutes > 0
                          ? ` (+${train.liveStatus.delayMinutes}m)`
                          : ''}
                      </span>
                    </div>
                    <h2 className="mt-1 font-display text-lg font-bold text-neutral-950 dark:text-white">
                      {train.name}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => onViewTrainDetails(train.id)}
                    className="flex items-center gap-1.5 rounded-full border border-neutral-200 px-3 py-1.5 text-xs font-semibold text-neutral-700 transition-colors hover:border-[#FF551A] hover:text-[#FF551A] dark:border-neutral-700 dark:text-neutral-200 dark:hover:border-[#FF551A] dark:hover:text-[#FF551A] whitespace-nowrap"
                  >
                    <Info className="h-3.5 w-3.5" />
                    Route & Schedule
                  </button>
                </div>

                {/* Timing Strip */}
                <div className="mt-4 grid grid-cols-3 items-center gap-4 border-y border-neutral-100 py-3.5 dark:border-neutral-800">
                  <div>
                    <p className="font-mono text-xl font-bold tabular-nums text-neutral-950 dark:text-white">
                      {train.departureTime}
                    </p>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400">
                      {train.fromStation.name} ({train.fromStation.code})
                    </p>
                  </div>

                  <div className="text-center">
                    <p className="flex items-center justify-center gap-1 font-mono text-xs font-medium tabular-nums text-neutral-600 dark:text-neutral-300">
                      <Clock className="h-3.5 w-3.5 text-[#FF551A]" />
                      {formatDuration(train.durationMinutes)}
                    </p>
                    <div className="my-1.5 h-px w-full bg-neutral-200 dark:bg-neutral-700" />
                    <p className="font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                      {train.distanceKm} km · {train.intermediateStopsCount} halts
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="font-mono text-xl font-bold tabular-nums text-neutral-950 dark:text-white">
                      {train.arrivalTime}
                    </p>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400">
                      {train.toStation.name} ({train.toStation.code})
                    </p>
                  </div>
                </div>

                {/* Classes Grid */}
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {train.classes
                    .filter((c) => classFilter === 'ALL' || c.travelClass === classFilter)
                    .map((cls) => (
                      <button
                        key={cls.travelClass}
                        type="button"
                        onClick={() => onSelectTrainClass(train, cls.travelClass)}
                        className="flex flex-col items-start rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-left transition-colors hover:border-[#FF551A] hover:bg-orange-50/50 dark:border-neutral-800 dark:bg-[#1B1C20] dark:hover:border-[#FF551A] dark:hover:bg-[#FF551A]/10"
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="font-mono text-xs font-bold text-neutral-950 dark:text-white">
                            {cls.travelClass}
                          </span>
                          <span className="font-mono text-xs font-bold tabular-nums text-[#FF551A]">
                            ₹{cls.totalFare.toFixed(0)}
                          </span>
                        </div>
                        <span
                          className={`mt-1 font-mono text-xs font-semibold tabular-nums ${
                            cls.availableSeats >= query.passengers
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {cls.availabilityStatus}
                        </span>
                        <span className="mt-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                          Select Seats →
                        </span>
                      </button>
                    ))}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
