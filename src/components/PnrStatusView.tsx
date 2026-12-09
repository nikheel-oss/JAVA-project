import React, { useEffect, useState } from 'react';
import { Download, Printer, Search, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { BookingRecord } from '../types';
import { downloadTicketPdf, generateQrDataUrl } from '../utils/pdfTicket';

interface PnrStatusViewProps {
  initialPnr?: string;
}

export const PnrStatusView: React.FC<PnrStatusViewProps> = ({ initialPnr = '' }) => {
  const { apiFetch } = useAuth();
  const [pnrInput, setPnrInput] = useState(initialPnr);
  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const lookupPnr = async (pnrValue: string) => {
    const clean = pnrValue.trim();
    if (!/^\d{10}$/.test(clean)) {
      setError('Enter a valid 10-digit numeric PNR number.');
      setBooking(null);
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch(`/api/pnr/${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'PNR not found.');
        setBooking(null);
      } else {
        setBooking(data.booking);
        const qr = await generateQrDataUrl(data.booking);
        setQrUrl(qr);
      }
    } catch {
      setError('Unable to reach PNR verification service.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialPnr && /^\d{10}$/.test(initialPnr)) {
      setPnrInput(initialPnr);
      lookupPnr(initialPnr);
    }
  }, [initialPnr]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    lookupPnr(pnrInput);
  };

  const formatDuration = (mins: number) => `${Math.floor(mins / 60)}h ${mins % 60}m`;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="no-print mb-8">
        <p className="text-xs font-semibold text-[#FF551A]">
          Simulated PNR Enquiry & QR Verification
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-neutral-950 dark:text-white">
          Check PNR Status
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Enter your 10-digit simulation PNR to view boarding pass details, coach berths, and payment status.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            maxLength={10}
            value={pnrInput}
            onChange={(e) => setPnrInput(e.target.value.replace(/\D/g, ''))}
            placeholder="Enter 10-digit PNR (e.g. 2123456789)"
            className="flex-1 rounded-full border border-neutral-300 bg-white px-5 py-3 font-mono text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-700 dark:bg-[#16171A] dark:text-white"
          />
          <button
            type="submit"
            disabled={loading}
            className="flex items-center justify-center gap-2 rounded-full bg-[#FF551A] px-7 py-3 text-sm font-semibold text-white hover:bg-[#E0430D] disabled:opacity-60"
          >
            <Search className="h-4 w-4" />
            {loading ? 'Checking...' : 'Check PNR'}
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {booking && (
        <div className="rounded-3xl border border-neutral-200 bg-white p-6 shadow-lg dark:border-neutral-800 dark:bg-[#16171A]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-100 dark:border-neutral-800">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-4 w-4" />
              Verified Simulation Record
            </span>
            <span className="font-mono text-xs text-neutral-500">
              Class {booking.travelClass} · {booking.journeyDate}
            </span>
          </div>

          {/* Curved Route Arc */}
          <div className="mt-4">
            <p className="text-center font-mono text-xs font-bold text-neutral-900 dark:text-white">
              {booking.train.distanceKm} KM
            </p>
            <svg viewBox="0 0 300 54" className="mx-auto w-full max-w-[270px]">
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
                <p className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
                  {booking.sourceStation.code}
                </p>
                <p className="text-xs text-neutral-500">{booking.sourceStation.name}</p>
              </div>
              <span className="rounded-xl bg-[#FF551A] px-3.5 py-1.5 font-mono text-xs font-semibold text-white">
                {formatDuration(booking.train.durationMinutes)}
              </span>
              <div className="text-right">
                <p className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
                  {booking.destinationStation.code}
                </p>
                <p className="text-xs text-neutral-500">{booking.destinationStation.name}</p>
              </div>
            </div>
          </div>

          {/* Orange Train Header Block */}
          <div className="mt-5 rounded-2xl bg-[#FF551A] p-5 text-white">
            <div className="flex items-center justify-between font-mono">
              <div>
                <p className="text-xs opacity-85">Depart</p>
                <p className="text-2xl font-bold">{booking.departureTime}</p>
              </div>
              <div className="text-center">
                <p className="text-xs font-bold">PNR {booking.pnr}</p>
                <p className="text-[11px] opacity-90">
                  {booking.train.trainNumber} · {booking.train.name}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs opacity-85">Arrive</p>
                <p className="text-2xl font-bold">{booking.arrivalTime}</p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-white/20 pt-2.5 text-xs font-mono">
              <span>Status: {booking.bookingStatus}</span>
              <span>
                ₹{booking.totalFare.toFixed(2)} · {booking.payment?.status || 'SUCCESS'}
              </span>
            </div>
          </div>

          {booking.cancellation && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
              Cancelled (Ref: <span className="font-mono font-bold">{booking.cancellation.cancellationRef}</span>) · Refund: ₹
              {booking.cancellation.refundAmount.toFixed(2)} ({booking.cancellation.refundStatus})
            </div>
          )}

          {/* Passenger Table + QR */}
          <div className="mt-4 flex flex-col sm:flex-row items-start justify-between gap-4 rounded-2xl border border-dashed border-neutral-300 bg-[#F6F6F7] p-4 dark:border-neutral-700 dark:bg-[#0D0E10]">
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-neutral-500">
                    <th className="pb-2 font-semibold">Passenger</th>
                    <th className="pb-2 font-semibold">Age/Gen</th>
                    <th className="pb-2 font-semibold">Seat</th>
                    <th className="pb-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {booking.passengers.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 font-semibold text-neutral-950 dark:text-white">{p.fullName}</td>
                      <td className="py-2 font-mono">{p.age}/{p.gender}</td>
                      <td className="py-2 font-mono font-semibold">
                        {p.coachCode && p.seatNumber
                          ? `${p.coachCode}-${p.seatNumber}`
                          : p.waitlistPosition
                            ? `Pos ${p.waitlistPosition}`
                            : 'Released'}
                      </td>
                      <td className="py-2 font-mono font-bold text-[#FF551A]">{p.passengerStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {qrUrl && (
              <img
                src={qrUrl}
                alt={`QR Code for ${booking.pnr}`}
                className="h-24 w-24 shrink-0 rounded-xl border border-neutral-200 bg-white p-1.5"
              />
            )}
          </div>

          <div className="no-print mt-4 flex gap-3">
            <button
              type="button"
              onClick={() => downloadTicketPdf(booking)}
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[#FF551A] py-2.5 text-xs font-semibold text-white hover:bg-[#E0430D]"
            >
              <Download className="h-4 w-4" />
              Download PDF Slip
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center justify-center gap-1.5 rounded-full border border-neutral-300 px-5 py-2.5 text-xs font-semibold text-neutral-700 dark:border-neutral-700 dark:text-neutral-200"
            >
              <Printer className="h-4 w-4" />
              Print
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
