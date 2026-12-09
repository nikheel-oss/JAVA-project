import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CreditCard,
  Download,
  Lock,
  Plus,
  Printer,
  Share2,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type {
  BookingRecord,
  CoachWithSeats,
  FareBreakdown,
  SavedPassenger,
  SeatInfo,
  TrainSearchResult,
} from '../types';
import { downloadTicketPdf, generateQrDataUrl } from '../utils/pdfTicket';

interface BookingFlowViewProps {
  train: TrainSearchResult;
  initialClass: string;
  journeyDate: string;
  initialPassengersCount: number;
  onBack: () => void;
  onOpenAuth: () => void;
  onGoToBookings: () => void;
}

interface PassengerFormItem {
  fullName: string;
  age: number;
  gender: 'Male' | 'Female' | 'Other';
  berthPreference: string;
  seatPreference: string;
}

export const BookingFlowView: React.FC<BookingFlowViewProps> = ({
  train,
  initialClass,
  journeyDate,
  initialPassengersCount,
  onBack,
  onOpenAuth,
  onGoToBookings,
}) => {
  const { user, apiFetch, refreshProfile } = useAuth();
  const [step, setStep] = useState<'seats' | 'passengers' | 'payment' | 'confirmed'>('seats');
  const [selectedClass, setSelectedClass] = useState(initialClass);
  const [coaches, setCoaches] = useState<CoachWithSeats[]>([]);
  const [activeCoachCode, setActiveCoachCode] = useState('');
  const [selectedSeats, setSelectedSeats] = useState<SeatInfo[]>([]);
  const [bookingMode, setBookingMode] = useState<'SEAT' | 'RAC' | 'WL'>('SEAT');
  const [lockExpiresAt, setLockExpiresAt] = useState<string | null>(null);
  const [countdownText, setCountdownText] = useState('');

  const [passengers, setPassengers] = useState<PassengerFormItem[]>(() =>
    Array.from({ length: Math.max(1, initialPassengersCount) }, () => ({
      fullName: '',
      age: 28,
      gender: 'Male',
      berthPreference: 'No Preference',
      seatPreference: 'Any',
    }))
  );
  const [savedPassengers, setSavedPassengers] = useState<SavedPassenger[]>([]);
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [contactPhone, setContactPhone] = useState(user?.phone || '9876543210');

  const [fareBreakdown, setFareBreakdown] = useState<FareBreakdown | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<
    'UPI' | 'DEBIT_CARD' | 'CREDIT_CARD' | 'NET_BANKING' | 'DEMO_WALLET'
  >('UPI');
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentFailureMsg, setPaymentFailureMsg] = useState('');

  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [error, setError] = useState('');
  const [shareToast, setShareToast] = useState('');

  useEffect(() => {
    if (user) {
      setContactEmail((prev) => prev || user.email);
      setContactPhone((prev) => prev || user.phone || '9876543210');
      apiFetch('/api/passengers')
        .then((r) => (r.ok ? r.json() : { passengers: [] }))
        .then((d) => setSavedPassengers(d.passengers || []))
        .catch(() => {});
    }
  }, [user, apiFetch]);

  const loadCoachSeats = async (cls: string) => {
    setError('');
    try {
      const res = await apiFetch(
        `/api/trains/${train.id}/seats?date=${encodeURIComponent(journeyDate)}&class=${encodeURIComponent(cls)}`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load coach seat layout.');
      }
      const loadedCoaches: CoachWithSeats[] = data.coaches || [];
      setCoaches(loadedCoaches);
      if (loadedCoaches.length > 0) {
        setActiveCoachCode(loadedCoaches[0].coachCode);
      }
      setSelectedSeats([]);
      setLockExpiresAt(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load coach seat layout.');
    }
  };

  useEffect(() => {
    loadCoachSeats(selectedClass);
  }, [selectedClass, train.id, journeyDate, user?.id]);

  useEffect(() => {
    fetch('/api/fare/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trainId: train.id,
        sourceCode: train.fromStation.code,
        destCode: train.toStation.code,
        travelClass: selectedClass,
        passengerCount: passengers.length,
      }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.breakdown) setFareBreakdown(d.breakdown);
      })
      .catch(() => {});
  }, [train.id, train.fromStation.code, train.toStation.code, selectedClass, passengers.length]);

  useEffect(() => {
    if (!lockExpiresAt) {
      setCountdownText('');
      return;
    }
    const timer = setInterval(() => {
      const diff = new Date(lockExpiresAt).getTime() - Date.now();
      if (diff <= 0) {
        setCountdownText('Expired');
        setLockExpiresAt(null);
        clearInterval(timer);
      } else {
        const mins = Math.floor(diff / 60000);
        const secs = Math.floor((diff % 60000) / 1000);
        setCountdownText(`${mins}:${secs.toString().padStart(2, '0')}`);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [lockExpiresAt]);

  const activeCoach = coaches.find((c) => c.coachCode === activeCoachCode) || coaches[0];

  const toggleSeat = (seat: SeatInfo) => {
    if (bookingMode !== 'SEAT') return;
    if (seat.status === 'BOOKED' || (seat.status === 'LOCKED' && !seat.lockedByMe)) return;

    setSelectedSeats((prev) => {
      const exists = prev.some((s) => s.id === seat.id);
      if (exists) return prev.filter((s) => s.id !== seat.id);
      if (prev.length >= 6) {
        setError('Maximum 6 seats can be booked per transaction.');
        return prev;
      }
      setError('');
      return [...prev, seat];
    });
  };

  const handleLockAndContinue = async () => {
    setError('');
    if (!user) {
      onOpenAuth();
      return;
    }

    if (bookingMode === 'SEAT') {
      if (selectedSeats.length === 0) {
        setError('Please select at least 1 seat, or switch to RAC/WL simulation mode.');
        return;
      }
      try {
        const res = await apiFetch('/api/seats/lock', {
          method: 'POST',
          body: JSON.stringify({
            trainId: train.id,
            journeyDate,
            seatIds: selectedSeats.map((s) => s.id),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Could not lock selected seats.');
          await loadCoachSeats(selectedClass);
          return;
        }
        setLockExpiresAt(data.expiresAt);

        setPassengers((prev) => {
          const needed = selectedSeats.length;
          if (prev.length === needed) return prev;
          if (prev.length > needed) return prev.slice(0, needed);
          return [
            ...prev,
            ...Array.from({ length: needed - prev.length }, () => ({
              fullName: '',
              age: 28,
              gender: 'Male' as const,
              berthPreference: 'No Preference',
              seatPreference: 'Any',
            })),
          ];
        });
      } catch {
        setError('Unable to lock seats. Please retry.');
        return;
      }
    }
    setStep('passengers');
  };

  const handleContinueToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    for (let i = 0; i < passengers.length; i++) {
      const p = passengers[i];
      if (!p.fullName || p.fullName.trim().length < 2) {
        setError(`Passenger ${i + 1}: Please enter a valid full name.`);
        return;
      }
      if (p.age < 1 || p.age > 120) {
        setError(`Passenger ${i + 1}: Age must be between 1 and 120.`);
        return;
      }
    }
    if (!contactEmail.includes('@')) {
      setError('Please enter a valid contact email.');
      return;
    }
    setPaymentFailureMsg('');
    setStep('payment');
  };

  const handleSimulatedPayment = async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setError('');
    setPaymentFailureMsg('');
    setProcessingPayment(true);

    await new Promise((r) => setTimeout(r, 850));

    try {
      const res = await apiFetch('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          trainId: train.id,
          sourceCode: train.fromStation.code,
          destCode: train.toStation.code,
          journeyDate,
          travelClass: selectedClass,
          passengers,
          selectedSeatIds: bookingMode === 'SEAT' ? selectedSeats.map((s) => s.id) : [],
          bookingMode,
          paymentMethod,
          simulateFailure,
          contactEmail,
          contactPhone,
        }),
      });
      const data = await res.json();

      if (res.status === 402 || data.paymentStatus === 'FAILED') {
        setPaymentFailureMsg(
          data.error || 'Simulated payment declined by demo bank. Try unchecking the failure toggle.'
        );
        setProcessingPayment(false);
        return;
      }
      if (!res.ok) {
        setError(data.error || 'Booking failed.');
        setProcessingPayment(false);
        return;
      }

      const fullRecord: BookingRecord = {
        ...data.booking,
        train: data.train,
        sourceStation: data.sourceStation,
        destinationStation: data.destinationStation,
        departureTime: data.departureTime,
        arrivalTime: data.arrivalTime,
        passengers: data.passengers,
        payment: data.payment,
        cancellation: null,
      };
      setConfirmedBooking(fullRecord);
      const qr = await generateQrDataUrl(fullRecord);
      setQrUrl(qr);
      setStep('confirmed');
      await refreshProfile();
    } catch {
      setError('Network error while completing simulated booking.');
    } finally {
      setProcessingPayment(false);
    }
  };

  const handleSafeShare = async () => {
    if (!confirmedBooking) return;
    const summary = `RailVista Ticket | PNR: ${confirmedBooking.pnr} | Train ${confirmedBooking.train.trainNumber} (${confirmedBooking.sourceStation.code} → ${confirmedBooking.destinationStation.code}) on ${confirmedBooking.journeyDate}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `RailVista Ticket ${confirmedBooking.pnr}`, text: summary });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(summary);
      setShareToast('Ticket summary copied to clipboard.');
    } catch {
      setShareToast(`Unable to copy automatically in this frame. PNR: ${confirmedBooking.pnr}`);
    }
    setTimeout(() => setShareToast(''), 3000);
  };

  const formatDuration = (mins: number) => `${Math.floor(mins / 60)}h ${mins % 60}m`;

  const stepIndex =
    step === 'seats' ? 0 : step === 'passengers' ? 1 : step === 'payment' ? 2 : 3;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header & Dribbble 3-Step Orange Stepper */}
      <div className="no-print mb-8 flex flex-wrap items-center justify-between gap-6 border-b border-neutral-200 pb-5 dark:border-neutral-800">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#FF551A] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Trains
          </button>
          <h1 className="font-display text-xl font-bold text-neutral-950 dark:text-white">
            <span className="font-mono text-[#FF551A]">{train.trainNumber}</span> · {train.name}
          </h1>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
            {train.fromStation.code} ({train.departureTime}) → {train.toStation.code} ({train.arrivalTime}) · {journeyDate}
          </p>
        </div>

        {/* Visual Stepper matching Frame 10 */}
        <div className="flex items-center gap-4 text-xs font-semibold">
          {[
            ['Seats', 0],
            ['Booking', 1],
            ['Payment', 2],
            ['Finish', 3],
          ].map(([label, idx], arrIdx) => {
            const done = stepIndex > Number(idx);
            const active = stepIndex === Number(idx);
            return (
              <React.Fragment key={String(label)}>
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full border-2 text-[11px] font-mono ${
                      done
                        ? 'border-[#FF551A] bg-[#FF551A] text-white'
                        : active
                          ? 'border-[#FF551A] text-[#FF551A]'
                          : 'border-neutral-300 text-neutral-400 dark:border-neutral-700'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : Number(idx) + 1}
                  </span>
                  <span
                    className={
                      active || done
                        ? 'text-neutral-950 dark:text-white'
                        : 'text-neutral-400 dark:text-neutral-500'
                    }
                  >
                    {label}
                  </span>
                </div>
                {arrIdx < 3 && <div className="hidden sm:block h-px w-6 bg-neutral-300 dark:bg-neutral-700" />}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* STEP 1: NOSE-CONE COACH SEAT MAP */}
      {step === 'seats' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8 space-y-5">
            {/* Class & Mode Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#16171A]">
              <div className="flex flex-wrap items-center gap-2">
                {train.classes.map((c) => (
                  <button
                    key={c.travelClass}
                    type="button"
                    onClick={() => setSelectedClass(c.travelClass)}
                    className={`rounded-full px-3.5 py-1.5 font-mono text-xs font-semibold transition-colors ${
                      selectedClass === c.travelClass
                        ? 'bg-[#FF551A] text-white'
                        : 'border border-neutral-200 text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {c.travelClass} · ₹{c.totalFare.toFixed(0)}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 rounded-full bg-neutral-100 p-1 dark:bg-[#0D0E10]">
                {(
                  [
                    ['SEAT', 'Seat Map'],
                    ['RAC', 'RAC Sim'],
                    ['WL', 'Waitlist Sim'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setBookingMode(mode)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      bookingMode === mode
                        ? 'bg-white text-neutral-950 shadow-xs dark:bg-[#1B1C20] dark:text-white'
                        : 'text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {bookingMode !== 'SEAT' ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 dark:border-amber-900/50 dark:bg-amber-950/30">
                <h2 className="font-display text-base font-bold text-amber-900 dark:text-amber-200">
                  {bookingMode === 'RAC'
                    ? 'Reservation Against Cancellation (RAC) Simulation Active'
                    : 'Waiting List (WL) Simulation Active'}
                </h2>
                <p className="mt-1.5 text-sm text-amber-800 dark:text-amber-300">
                  {bookingMode === 'RAC'
                    ? 'Passengers will receive shared RAC side-lower allocations for simulation testing.'
                    : 'Passengers will be placed in Waiting List order so you can verify WL PNR status.'}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-[#16171A]">
                {/* Legend matching Dribbble Frame 10 */}
                <div className="mb-6 flex flex-wrap items-center justify-center gap-6 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  <span className="flex items-center gap-2">
                    <span className="h-3.5 w-3.5 rounded-full bg-emerald-600" />
                    Available
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="h-3.5 w-3.5 rounded-full bg-[#FF551A]" />
                    Selected
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="h-3.5 w-3.5 rounded-full bg-neutral-300 dark:bg-neutral-700" />
                    Unavailable
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="h-3.5 w-3.5 rounded-full bg-amber-500" />
                    Locked
                  </span>
                </div>

                {/* Train Nose-Cone Coach Body + Right Vertical Coach Rail */}
                <div className="flex flex-col sm:flex-row items-start justify-center gap-6">
                  {activeCoach ? (
                    <div className="mx-auto w-full max-w-md rounded-t-[110px] rounded-b-3xl border border-neutral-200 bg-[#F6F6F7] px-6 pb-8 pt-10 dark:border-neutral-800 dark:bg-[#0D0E10]">
                      {/* Train Windshield Graphic */}
                      <div className="mx-auto mb-5 h-10 w-36 rounded-t-[60px] rounded-b-xl bg-neutral-200/80 dark:bg-neutral-800/80 flex items-center justify-center">
                        <span className="font-mono text-xs font-bold text-neutral-600 dark:text-neutral-300">
                          Coach {activeCoach.coachCode} · {activeCoach.travelClass}
                        </span>
                      </div>

                      {/* Seat Grid with Aisle Gap */}
                      <div
                        className={`grid gap-2.5 ${
                          activeCoach.travelClass === 'CC'
                            ? 'grid-cols-5'
                            : activeCoach.travelClass === '1A'
                              ? 'grid-cols-2'
                              : 'grid-cols-4'
                        }`}
                      >
                        {activeCoach.seats.map((seat) => {
                          const isSelected = selectedSeats.some((s) => s.id === seat.id);
                          const isBooked = seat.status === 'BOOKED';
                          const isLockedOther = seat.status === 'LOCKED' && !seat.lockedByMe;
                          const disabled = isBooked || isLockedOther;

                          return (
                            <button
                              key={seat.id}
                              type="button"
                              disabled={disabled}
                              onClick={() => toggleSeat(seat)}
                              title={`Seat ${seat.seatNumber} · ${seat.berthType}`}
                              className={`flex flex-col items-center justify-center rounded-xl py-2.5 px-1.5 font-mono transition-transform active:scale-95 ${
                                isSelected
                                  ? 'bg-[#FF551A] text-white shadow-sm'
                                  : isBooked
                                    ? 'cursor-not-allowed bg-neutral-200 text-neutral-400 dark:bg-neutral-800 dark:text-neutral-600'
                                    : isLockedOther
                                      ? 'cursor-not-allowed bg-amber-500/20 text-amber-700 border border-amber-500 dark:text-amber-300'
                                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                              }`}
                            >
                              <span className="text-xs font-bold tabular-nums">
                                {seat.seatNumber.toString().padStart(2, '0')}
                              </span>
                              <span className="text-[10px] opacity-90">{seat.berthType}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <p className="py-12 text-center text-sm text-neutral-500 w-full">
                      No coaches available for this class.
                    </p>
                  )}

                  {/* Vertical Coach Rail matching Dribbble Frame 10 */}
                  {coaches.length > 0 && (
                    <div className="flex sm:flex-col gap-2 self-center sm:self-start overflow-x-auto pb-2 sm:pb-0">
                      {coaches.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setActiveCoachCode(c.coachCode)}
                          className={`rounded-full px-3.5 py-2.5 font-mono text-xs font-bold transition-colors whitespace-nowrap ${
                            activeCoachCode === c.coachCode
                              ? 'bg-[#FF551A] text-white shadow-md'
                              : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-neutral-300'
                          }`}
                        >
                          {c.coachCode}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Summary Sidebar */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]">
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                Seat & Fare Summary
              </h2>
              <div className="mt-3 space-y-2 text-xs text-neutral-600 dark:text-neutral-300">
                <div className="flex justify-between">
                  <span>Selected Class</span>
                  <span className="font-mono font-semibold">{selectedClass}</span>
                </div>
                <div className="flex justify-between">
                  <span>Selected Seats</span>
                  <span className="font-mono font-bold text-[#FF551A]">
                    {bookingMode === 'SEAT'
                      ? selectedSeats.length > 0
                        ? selectedSeats
                            .map((s) => {
                              const coach = coaches.find((c) => c.id === s.coachId);
                              return `${coach?.coachCode || ''}-${s.seatNumber}`;
                            })
                            .join(', ')
                        : 'None selected'
                      : `${passengers.length} (${bookingMode})`}
                  </span>
                </div>
              </div>

              {fareBreakdown && (
                <div className="mt-4 border-t border-neutral-100 pt-4 space-y-1.5 text-xs font-mono tabular-nums dark:border-neutral-800">
                  <div className="flex justify-between text-neutral-500">
                    <span>Base + Distance</span>
                    <span>₹{(fareBreakdown.baseFare + fareBreakdown.distanceFare).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-neutral-500">
                    <span>Res. + SF + GST + Fee</span>
                    <span>
                      ₹
                      {(
                        fareBreakdown.reservationCharge +
                        fareBreakdown.classCharge +
                        fareBreakdown.taxAmount +
                        fareBreakdown.convenienceFee
                      ).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-neutral-200 pt-2 text-base font-bold text-neutral-950 dark:border-neutral-800 dark:text-white">
                    <span>Ticket Price</span>
                    <span>₹{fareBreakdown.totalFare.toFixed(2)}</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleLockAndContinue}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#FF551A] py-3 text-sm font-semibold text-white hover:bg-[#E0430D]"
              >
                <Lock className="h-4 w-4" />
                {user ? 'Proceed to Booking' : 'Sign In to Lock Seats'}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* STEP 2: PASSENGER DETAILS + PERFORATED TICKET SUMMARY */}
      {step === 'passengers' && (
        <form onSubmit={handleContinueToPayment} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8 space-y-5">
            {countdownText && (
              <div className="flex items-center justify-between rounded-xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-xs font-medium text-orange-900 dark:border-orange-900/50 dark:bg-orange-950/30 dark:text-orange-200">
                <span>Please complete payment before seat lock expires</span>
                <span className="font-mono font-bold tabular-nums">{countdownText}</span>
              </div>
            )}

            {savedPassengers.length > 0 && (
              <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#16171A]">
                <p className="mb-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Quick-fill Saved Passengers:
                </p>
                <div className="flex flex-wrap gap-2">
                  {savedPassengers.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => {
                        setPassengers((prev) => {
                          const idx = prev.findIndex((p) => !p.fullName);
                          const target = idx >= 0 ? idx : 0;
                          const copy = [...prev];
                          copy[target] = {
                            fullName: sp.fullName,
                            age: sp.age,
                            gender: (sp.gender as 'Male' | 'Female' | 'Other') || 'Male',
                            berthPreference: sp.berthPreference,
                            seatPreference: sp.seatPreference,
                          };
                          return copy;
                        });
                      }}
                      className="rounded-full border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:border-[#FF551A] dark:border-neutral-700 dark:text-neutral-200"
                    >
                      + {sp.fullName} ({sp.age})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {passengers.map((p, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]"
              >
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-neutral-950 dark:text-white">
                    Passenger {idx + 1}
                    {bookingMode === 'SEAT' && selectedSeats[idx] && (
                      <span className="ml-2 font-mono text-xs font-semibold text-[#FF551A]">
                        · Seat {selectedSeats[idx].seatNumber} ({selectedSeats[idx].berthType})
                      </span>
                    )}
                  </h3>
                  {bookingMode !== 'SEAT' && passengers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setPassengers((prev) => prev.filter((_, i) => i !== idx))}
                      className="flex items-center gap-1 text-xs text-red-600 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <label className="mb-1 block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={p.fullName}
                      onChange={(e) =>
                        setPassengers((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, fullName: e.target.value } : item))
                        )
                      }
                      placeholder="Full Name"
                      className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] px-3 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                      Age
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={120}
                      required
                      value={p.age}
                      onChange={(e) =>
                        setPassengers((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, age: Number(e.target.value) } : item))
                        )
                      }
                      className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] px-3 py-2 font-mono text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                      Gender
                    </label>
                    <select
                      value={p.gender}
                      onChange={(e) =>
                        setPassengers((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, gender: e.target.value as PassengerFormItem['gender'] } : item
                          )
                        )
                      }
                      className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] px-2.5 py-2 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                      Berth Pref
                    </label>
                    <select
                      value={p.berthPreference}
                      onChange={(e) =>
                        setPassengers((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, berthPreference: e.target.value } : item
                          )
                        )
                      }
                      className="w-full rounded-xl border border-neutral-200 bg-[#F6F6F7] px-2.5 py-2 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                    >
                      <option value="No Preference">No Preference</option>
                      <option value="Lower">Lower</option>
                      <option value="Middle">Middle</option>
                      <option value="Upper">Upper</option>
                      <option value="Side Lower">Side Lower</option>
                      <option value="Window">Window</option>
                    </select>
                  </div>
                </div>
              </div>
            ))}

            {bookingMode !== 'SEAT' && passengers.length < 6 && (
              <button
                type="button"
                onClick={() =>
                  setPassengers((prev) => [
                    ...prev,
                    {
                      fullName: '',
                      age: 26,
                      gender: 'Male',
                      berthPreference: 'No Preference',
                      seatPreference: 'Any',
                    },
                  ])
                }
                className="flex items-center gap-1.5 rounded-full border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200"
              >
                <Plus className="h-4 w-4" />
                Add Passenger
              </button>
            )}

            <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]">
              <h3 className="mb-3 font-display text-sm font-bold text-neutral-950 dark:text-white">
                Digital Ticket Contact Details
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="Contact Email"
                  className="rounded-xl border border-neutral-200 bg-[#F6F6F7] px-3.5 py-2.5 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                />
                <input
                  type="tel"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Mobile Number"
                  className="rounded-xl border border-neutral-200 bg-[#F6F6F7] px-3.5 py-2.5 font-mono text-sm text-neutral-950 dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Perforated Ticket Summary Sidebar matching Dribbble Frame 10 */}
          <aside className="lg:col-span-4">
            <div className="relative rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#16171A]">
              <div className="border-b border-dashed border-neutral-300 pb-4 dark:border-neutral-700">
                <p className="text-xs font-semibold text-[#FF551A]">Ticket Summary</p>
                <h2 className="mt-1 font-display text-base font-bold text-neutral-950 dark:text-white">
                  {train.name} ({train.trainNumber})
                </h2>
                <div className="mt-3 flex items-center justify-between text-xs font-mono">
                  <div>
                    <p className="text-neutral-500">{train.fromStation.code}</p>
                    <p className="font-bold text-sm text-neutral-950 dark:text-white">{train.departureTime}</p>
                  </div>
                  <div className="text-center text-neutral-400">
                    <p>{formatDuration(train.durationMinutes)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-neutral-500">{train.toStation.code}</p>
                    <p className="font-bold text-sm text-neutral-950 dark:text-white">{train.arrivalTime}</p>
                  </div>
                </div>
              </div>

              {fareBreakdown && (
                <div className="mt-4 space-y-1.5 text-xs font-mono tabular-nums">
                  <div className="flex justify-between text-neutral-500">
                    <span>Base ({fareBreakdown.passengerCount} pax)</span>
                    <span>₹{fareBreakdown.baseFare.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-neutral-500">
                    <span>Distance ({fareBreakdown.distanceKm} km)</span>
                    <span>₹{fareBreakdown.distanceFare.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-neutral-500">
                    <span>Res. + SF Charges</span>
                    <span>₹{(fareBreakdown.reservationCharge + fareBreakdown.classCharge).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-neutral-500">
                    <span>GST + Fee</span>
                    <span>₹{(fareBreakdown.taxAmount + fareBreakdown.convenienceFee).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between border-t border-neutral-200 pt-2.5 text-base font-bold text-neutral-950 dark:border-neutral-800 dark:text-white">
                    <span>Total Payable</span>
                    <span>₹{fareBreakdown.totalFare.toFixed(2)}</span>
                  </div>
                </div>
              )}

              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('seats')}
                  className="rounded-full border border-neutral-300 px-4 py-2.5 text-xs font-semibold text-neutral-700 dark:border-neutral-700 dark:text-neutral-200"
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-full bg-[#FF551A] py-2.5 text-sm font-semibold text-white hover:bg-[#E0430D]"
                >
                  Proceed to Payment
                </button>
              </div>
            </div>
          </aside>
        </form>
      )}

      {/* STEP 3: PAYMENT GATEWAY GRID MATCHING FRAME 10 */}
      {step === 'payment' && (
        <div className="mx-auto max-w-2xl rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-[#16171A]">
          <div className="mb-5 flex items-start gap-3 rounded-xl border border-orange-200 bg-orange-50 p-3.5 text-xs text-orange-950 dark:border-orange-900/50 dark:bg-orange-950/30 dark:text-orange-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF551A]" />
            <div>
              <strong>Simulated Payment Notice:</strong> Please complete simulated payment before the 10-minute seat lock expires. No real card numbers, CVVs, or UPI PINs are collected.
            </div>
          </div>

          <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
            Select Simulated Payment Method
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {(
              [
                ['UPI', 'Demo UPI'],
                ['DEBIT_CARD', 'Demo Debit'],
                ['CREDIT_CARD', 'Demo Credit'],
                ['NET_BANKING', 'Net Banking'],
                ['DEMO_WALLET', 'Demo Wallet'],
              ] as const
            ).map(([method, label]) => (
              <button
                key={method}
                type="button"
                onClick={() => setPaymentMethod(method)}
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border p-4 text-center text-xs font-bold transition-colors ${
                  paymentMethod === method
                    ? 'border-[#FF551A] bg-orange-50 text-[#FF551A] dark:bg-orange-950/30'
                    : 'border-neutral-200 bg-[#F6F6F7] text-neutral-800 hover:border-neutral-300 dark:border-neutral-800 dark:bg-[#0D0E10] dark:text-neutral-200'
                }`}
              >
                <CreditCard className="h-5 w-5" />
                {label}
              </button>
            ))}
          </div>

          <label className="mt-5 flex items-center gap-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer">
            <input
              type="checkbox"
              checked={simulateFailure}
              onChange={(e) => setSimulateFailure(e.target.checked)}
              className="rounded border-neutral-300 accent-[#FF551A]"
            />
            Simulate Bank Decline / Payment Failure (QA Test Mode)
          </label>

          {paymentFailureMsg && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Simulated Payment Failed</p>
                <p className="mt-0.5">{paymentFailureMsg}</p>
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-neutral-200 pt-5 dark:border-neutral-800">
            <div>
              <p className="text-xs text-neutral-500">Total Simulated Fare</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">
                ₹{fareBreakdown?.totalFare.toFixed(2) || '0.00'}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={processingPayment}
                onClick={() => setStep('passengers')}
                className="rounded-full border border-neutral-300 px-5 py-2.5 text-xs font-semibold text-neutral-700 dark:border-neutral-700 dark:text-neutral-200"
              >
                Back
              </button>
              <button
                type="button"
                disabled={processingPayment}
                onClick={handleSimulatedPayment}
                className="rounded-full bg-[#FF551A] px-7 py-2.5 text-sm font-semibold text-white hover:bg-[#E0430D] disabled:opacity-60"
              >
                {processingPayment ? 'Processing Demo Payment...' : 'Make Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: BOARDING PASS DIGITAL E-TICKET MATCHING FRAMES 5 & 7 */}
      {step === 'confirmed' && confirmedBooking && (
        <div className="mx-auto max-w-xl space-y-5">
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onGoToBookings}
              className="text-xs font-semibold text-[#FF551A] hover:underline"
            >
              ← View All My Bookings
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-700 dark:border-neutral-700 dark:bg-[#16171A] dark:text-neutral-200"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={handleSafeShare}
                className="flex items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-700 dark:border-neutral-700 dark:bg-[#16171A] dark:text-neutral-200"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
            </div>
          </div>

          {shareToast && <p className="text-xs font-medium text-[#FF551A]">{shareToast}</p>}

          {/* Iconic Boarding Pass Card */}
          <div className="rounded-3xl border border-neutral-200 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-[#16171A]">
            <p className="text-center text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              Boarding Pass · Educational Simulation Ticket
            </p>

            {/* Curved Route Arc */}
            <div className="mt-4">
              <p className="text-center font-mono text-xs font-bold text-neutral-900 dark:text-white">
                {confirmedBooking.train.distanceKm} KM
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
                    {confirmedBooking.sourceStation.code}
                  </p>
                  <p className="text-xs text-neutral-500">Departure</p>
                </div>
                <span className="rounded-xl bg-[#FF551A] px-3.5 py-1.5 font-mono text-xs font-semibold text-white">
                  {formatDuration(confirmedBooking.train.durationMinutes)}
                </span>
                <div className="text-right">
                  <p className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
                    {confirmedBooking.destinationStation.code}
                  </p>
                  <p className="text-xs text-neutral-500">Arrival</p>
                </div>
              </div>
            </div>

            {/* Orange Header Card */}
            <div className="mt-5 rounded-2xl bg-[#FF551A] p-5 text-white">
              <div className="flex items-center justify-between font-mono">
                <div>
                  <p className="text-xs opacity-85">Depart</p>
                  <p className="text-2xl font-bold">{confirmedBooking.departureTime}</p>
                </div>
                <div className="text-center">
                  <p className="text-xs font-bold tracking-wider">
                    PNR {confirmedBooking.pnr}
                  </p>
                  <p className="text-[11px] opacity-90">{confirmedBooking.train.trainNumber}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs opacity-85">Arrive</p>
                  <p className="text-2xl font-bold">{confirmedBooking.arrivalTime}</p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-white/20 pt-2.5 text-xs">
                <span>Date: {confirmedBooking.journeyDate}</span>
                <span className="font-mono font-bold">Status: {confirmedBooking.bookingStatus}</span>
              </div>
            </div>

            {/* Ticket Details & QR Code */}
            <div className="mt-4 rounded-2xl border border-dashed border-neutral-300 bg-[#F6F6F7] p-5 dark:border-neutral-700 dark:bg-[#0D0E10]">
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1.5 text-xs">
                  <p className="font-display text-sm font-bold text-neutral-950 dark:text-white">
                    {confirmedBooking.passengers[0]?.fullName}
                    {confirmedBooking.passengers.length > 1
                      ? ` + ${confirmedBooking.passengers.length - 1} more`
                      : ''}
                  </p>
                  <p className="text-neutral-500">
                    Class {confirmedBooking.travelClass} · Booking #RV-{confirmedBooking.id}
                  </p>
                  <p className="font-mono text-neutral-700 dark:text-neutral-300">
                    Seats:{' '}
                    {confirmedBooking.passengers
                      .map((p) =>
                        p.coachCode && p.seatNumber
                          ? `${p.coachCode}-${p.seatNumber}`
                          : `${p.passengerStatus}-${p.waitlistPosition || ''}`
                      )
                      .join(', ')}
                  </p>
                  <p className="font-mono text-neutral-500">
                    TXN: {confirmedBooking.payment?.transactionId} · ₹{confirmedBooking.totalFare.toFixed(2)}
                  </p>
                </div>
                {qrUrl && (
                  <img
                    src={qrUrl}
                    alt={`QR Code for PNR ${confirmedBooking.pnr}`}
                    className="h-24 w-24 shrink-0 rounded-xl border border-neutral-200 bg-white p-1.5"
                  />
                )}
              </div>

              <button
                type="button"
                onClick={() => downloadTicketPdf(confirmedBooking)}
                className="no-print mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#FF551A] py-3 text-sm font-semibold text-white hover:bg-[#E0430D]"
              >
                <Download className="h-4 w-4" />
                Download PDF Ticket
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
