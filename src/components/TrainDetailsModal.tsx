import React, { useEffect, useState } from 'react';
import { MapPin, Train, X } from 'lucide-react';
import type { FareBreakdown, RouteStop } from '../types';

interface TrainDetailsModalProps {
  trainId: number | null;
  journeyDate: string;
  fromCode?: string;
  toCode?: string;
  onClose: () => void;
  onBookTrain?: (trainId: number, travelClass: string) => void;
  onTrackLive?: (trainNumber: string) => void;
}

interface TrainDetailPayload {
  train: {
    id: number;
    trainNumber: string;
    name: string;
    trainType: string;
    departureTime: string;
    arrivalTime: string;
    durationMinutes: number;
    distanceKm: number;
    operatingDays: string;
    sourceStation: { code: string; name: string; city: string };
    destinationStation: { code: string; name: string; city: string };
  };
  route: RouteStop[];
  faresByClass: {
    travelClass: string;
    className: string;
    coaches: string[];
    totalSeats: number;
    availableSeats: number;
    breakdown: FareBreakdown | null;
  }[];
  segmentDistance: number;
  liveStatus: { status: string; delayMinutes: number; currentStationCode: string };
}

export const TrainDetailsModal: React.FC<TrainDetailsModalProps> = ({
  trainId,
  journeyDate,
  fromCode,
  toCode,
  onClose,
  onBookTrain,
  onTrackLive,
}) => {
  const [data, setData] = useState<TrainDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!trainId) return;
    setLoading(true);
    setLoadError('');
    const params = new URLSearchParams({ date: journeyDate });
    if (fromCode) params.set('from', fromCode);
    if (toCode) params.set('to', toCode);

    fetch(`/api/trains/${trainId}?${params.toString()}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d?.train) {
          throw new Error(d?.error || 'Unable to load train details.');
        }
        return d as TrainDetailPayload;
      })
      .then((d) => setData(d))
      .catch((err: unknown) => {
        setData(null);
        setLoadError(err instanceof Error ? err.message : 'Unable to load train details.');
      })
      .finally(() => setLoading(false));
  }, [trainId, journeyDate, fromCode, toCode]);

  if (!trainId) return null;

  const formatDuration = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m`;
  };

  // Compute normalized coordinates for SVG route map visualization
  const routeStops = data?.route || [];
  const lats = routeStops.map((r) => r.station?.latitude || 22);
  const lngs = routeStops.map((r) => r.station?.longitude || 77);
  const minLat = Math.min(...lats, 10);
  const maxLat = Math.max(...lats, 30);
  const minLng = Math.min(...lngs, 70);
  const maxLng = Math.max(...lngs, 90);

  const projectPoint = (lat: number, lng: number) => {
    const x = 30 + ((lng - minLng) / Math.max(1, maxLng - minLng)) * 260;
    const y = 170 - ((lat - minLat) / Math.max(1, maxLat - minLat)) * 140;
    return { x, y };
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#16171A]">
        <button
          type="button"
          onClick={onClose}
          className="sticky float-right top-0 rounded-full p-2 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
          aria-label="Close train details"
        >
          <X className="h-5 w-5" />
        </button>

        {loading ? (
          <div className="py-16 text-center text-sm text-neutral-500 dark:text-neutral-400">
            Loading train schedule and route telemetry...
          </div>
        ) : loadError || !data ? (
          <div className="py-14 text-center space-y-3">
            <p className="text-sm font-medium text-red-600 dark:text-red-400">
              {loadError || 'Train schedule details are unavailable.'}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-[#FF551A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#E0430D]"
            >
              Close
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Header */}
            <div className="border-b border-neutral-200 pb-4 dark:border-neutral-800">
              <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                <span className="font-mono font-bold text-[#FF551A]">
                  {data.train.trainNumber}
                </span>
                <span>·</span>
                <span>{data.train.trainType}</span>
                <span>·</span>
                <span>Demonstration Schedule</span>
                <span>·</span>
                <span
                  className={
                    data.liveStatus.status === 'On Time'
                      ? 'font-medium text-emerald-700 dark:text-emerald-400'
                      : 'font-medium text-amber-700 dark:text-amber-400'
                  }
                >
                  Simulated Status: {data.liveStatus.status}
                  {data.liveStatus.delayMinutes > 0 ? ` (+${data.liveStatus.delayMinutes}m)` : ''}
                </span>
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-neutral-950 dark:text-white">
                {data.train.name}
              </h2>
              <div className="mt-2 flex flex-wrap gap-4 text-sm text-neutral-600 dark:text-neutral-300">
                <span>
                  {data.train.sourceStation.name} ({data.train.sourceStation.code}) →{' '}
                  {data.train.destinationStation.name} ({data.train.destinationStation.code})
                </span>
                <span className="font-mono tabular-nums">
                  {formatDuration(data.train.durationMinutes)} · {data.train.distanceKm} km
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Operating Days:{' '}
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">
                    {data.train.operatingDays}
                  </span>
                </p>
                {onTrackLive && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onTrackLive(data.train.trainNumber);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#FF551A]/40 bg-orange-50/70 px-3.5 py-1.5 text-xs font-semibold text-[#FF551A] transition-colors hover:bg-[#FF551A] hover:text-white dark:bg-[#FF551A]/10"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Track in Find My Train
                  </button>
                )}
              </div>
            </div>

            {/* Route Timeline & Geographic Route Map */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <h3 className="mb-3 font-display text-sm font-semibold text-neutral-950 dark:text-white">
                  Route Timeline & Station Halts
                </h3>
                <div className="overflow-x-auto rounded-2xl border border-neutral-200 dark:border-neutral-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-neutral-50 text-neutral-600 dark:bg-[#1B1C20] dark:text-neutral-300">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">#</th>
                        <th className="px-3 py-2.5 font-semibold">Station</th>
                        <th className="px-3 py-2.5 font-semibold">Arr / Dep</th>
                        <th className="px-3 py-2.5 font-semibold">Halt</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Dist</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Plat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                      {data.route.map((stop) => {
                        const isLiveHere = data.liveStatus.currentStationCode === stop.station.code;
                        return (
                          <tr
                            key={stop.id}
                            className={
                              isLiveHere
                                ? 'bg-orange-50/70 dark:bg-[#FF551A]/10'
                                : 'bg-white dark:bg-[#16171A]'
                            }
                          >
                            <td className="px-3 py-2.5 font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                              {stop.stopOrder}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-medium text-neutral-950 dark:text-white">
                                {stop.station.name}{' '}
                                <span className="font-mono text-neutral-500 dark:text-neutral-400">
                                  ({stop.station.code})
                                </span>
                              </div>
                              {isLiveHere && (
                                <div className="text-[11px] font-semibold text-[#FF551A]">
                                  Simulated Current Position
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                              {stop.arrivalTime} / {stop.departureTime}
                              <span className="ml-1 text-neutral-400">D{stop.dayNumber}</span>
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                              {stop.haltMinutes > 0 ? `${stop.haltMinutes}m` : 'Origin/End'}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                              {stop.distanceFromSourceKm} km
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                              PF {stop.platformNumber}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* SVG Route Map Visualization */}
              <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-[#1B1C20]">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
                    Corridor Map
                  </h3>
                  <MapPin className="h-4 w-4 text-[#FF551A]" />
                </div>
                <svg
                  viewBox="0 0 320 200"
                  className="w-full rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#0D0E10]"
                >
                  {routeStops.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="#FF551A"
                      strokeWidth="2.5"
                      strokeDasharray="4 3"
                      points={routeStops
                        .map((s) => {
                          const pt = projectPoint(s.station.latitude || 22, s.station.longitude || 77);
                          return `${pt.x},${pt.y}`;
                        })
                        .join(' ')}
                    />
                  )}
                  {routeStops.map((s) => {
                    const pt = projectPoint(s.station.latitude || 22, s.station.longitude || 77);
                    const isCurrent = data.liveStatus.currentStationCode === s.station.code;
                    return (
                      <g key={s.id}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isCurrent ? 6 : 4}
                          fill={isCurrent ? '#FF551A' : '#10B981'}
                          stroke="#FFFFFF"
                          strokeWidth="1.5"
                        />
                        <text
                          x={pt.x + 7}
                          y={pt.y + 3}
                          fontSize="9"
                          fontFamily="JetBrains Mono, monospace"
                          className="fill-neutral-700 dark:fill-neutral-200"
                        >
                          {s.station.code}
                        </text>
                      </g>
                    );
                  })}
                </svg>
                <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
                  Orange marker indicates simulated live corridor position (
                  {data.liveStatus.currentStationCode || 'Origin'}).
                </p>
              </div>
            </div>

            {/* Coach Composition & Fare Breakdown */}
            <div>
              <h3 className="mb-3 font-display text-sm font-semibold text-neutral-950 dark:text-white">
                Coach Classes, Availability & Fare Breakdown ({data.segmentDistance} km segment)
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.faresByClass.map((cls) => (
                  <div
                    key={cls.travelClass}
                    className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-[#1B1C20]"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold text-neutral-950 dark:text-white">
                          {cls.travelClass} · {cls.className}
                        </span>
                        <span className="font-mono text-sm font-bold tabular-nums text-[#FF551A]">
                          ₹{cls.breakdown?.totalFare.toFixed(0)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                        Coaches: <span className="font-mono">{cls.coaches.join(', ')}</span>
                      </p>
                      <p className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {cls.availableSeats} of {cls.totalSeats} seats available for {journeyDate}
                      </p>
                      {cls.breakdown && (
                        <div className="mt-2 space-y-0.5 border-t border-neutral-200 pt-2 font-mono text-[11px] tabular-nums text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                          <div className="flex justify-between">
                            <span>Base + Distance</span>
                            <span>₹{(cls.breakdown.baseFare + cls.breakdown.distanceFare).toFixed(0)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Res. + SF + GST + Fee</span>
                            <span>
                              ₹
                              {(
                                cls.breakdown.reservationCharge +
                                cls.breakdown.classCharge +
                                cls.breakdown.taxAmount +
                                cls.breakdown.convenienceFee
                              ).toFixed(0)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                    {onBookTrain && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onBookTrain(data.train.id, cls.travelClass);
                        }}
                        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full bg-[#FF551A] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E0430D]"
                      >
                        <Train className="h-3.5 w-3.5" />
                        Select {cls.travelClass} Seats
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
