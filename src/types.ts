export interface Station {
  id: number;
  code: string;
  name: string;
  city: string;
  state: string;
  zone: string;
  platforms: number;
  latitude: number | null;
  longitude: number | null;
}

export interface RouteStop {
  id: number;
  trainId: number;
  stationId: number;
  stopOrder: number;
  arrivalTime: string;
  departureTime: string;
  haltMinutes: number;
  distanceFromSourceKm: number;
  platformNumber: string;
  dayNumber: number;
  station: Station;
}

export interface ClassAvailability {
  travelClass: string;
  className: string;
  totalSeats: number;
  availableSeats: number;
  availabilityStatus: string;
  perPassengerFare: number;
  totalFare: number;
}

export interface TrainLiveStatus {
  status: string;
  delayMinutes: number;
  currentStationCode: string | null;
}

export interface TrainSearchResult {
  id: number;
  trainNumber: string;
  name: string;
  trainType: string;
  isDemoData: boolean;
  operatingDays: string;
  runsOnSelectedDate: boolean;
  fromStation: Station;
  toStation: Station;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  distanceKm: number;
  intermediateStopsCount: number;
  intermediateStops: RouteStop[];
  classes: ClassAvailability[];
  liveStatus: TrainLiveStatus;
}

export interface TrainSummary {
  id: number;
  trainNumber: string;
  name: string;
  trainType: string;
  sourceStationId: number;
  destinationStationId: number;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  distanceKm: number;
  operatingDays: string;
  isActive: boolean;
  isDemoData: boolean;
  sourceStation: Station | null;
  destinationStation: Station | null;
  classes: string[];
  liveStatus: TrainLiveStatus;
}

export interface SeatInfo {
  id: number;
  coachId: number;
  seatNumber: number;
  berthType: string;
  isWindow: boolean;
  status: 'AVAILABLE' | 'BOOKED' | 'LOCKED';
  lockedByMe: boolean;
  lockExpiresAt: string | null;
}

export interface CoachWithSeats {
  id: number;
  trainId: number;
  coachCode: string;
  travelClass: string;
  totalSeats: number;
  coachOrder: number;
  seats: SeatInfo[];
}

export interface FareBreakdown {
  passengerCount: number;
  distanceKm: number;
  perPassengerBase: number;
  baseFare: number;
  distanceFare: number;
  classCharge: number;
  reservationCharge: number;
  taxAmount: number;
  convenienceFee: number;
  totalFare: number;
}

export interface FareRule {
  id: number;
  travelClass: string;
  className: string;
  baseFare: number;
  perKmRate: number;
  reservationCharge: number;
  superfastCharge: number;
  gstPercent: number;
  convenienceFee: number;
  cancellationFeePercent: number;
}

export interface BookingPassenger {
  id: number;
  bookingId: number;
  fullName: string;
  age: number;
  gender: string;
  berthPreference: string;
  coachCode: string;
  seatId: number | null;
  seatNumber: number | null;
  berthType: string;
  passengerStatus: string;
  waitlistPosition: number | null;
}

export interface PaymentRecord {
  id: number;
  bookingId: number;
  transactionId: string;
  paymentMethod: string;
  amount: number;
  status: string;
  gatewayReference: string;
  isSimulated: boolean;
  createdAt: string;
}

export interface CancellationRecord {
  id: number;
  bookingId: number;
  cancellationRef: string;
  reason: string;
  originalAmount: number;
  cancellationCharge: number;
  refundAmount: number;
  refundStatus: string;
  cancelledAt: string;
}

export interface BookingRecord {
  id: number;
  pnr: string;
  userId: number;
  trainId: number;
  journeyDate: string;
  travelClass: string;
  bookingStatus: string;
  baseFare: number;
  distanceFare: number;
  classCharge: number;
  reservationCharge: number;
  taxAmount: number;
  convenienceFee: number;
  totalFare: number;
  contactEmail: string;
  contactPhone: string;
  createdAt: string;
  train: {
    id: number;
    trainNumber: string;
    name: string;
    trainType: string;
    departureTime: string;
    arrivalTime: string;
    durationMinutes: number;
    distanceKm: number;
  };
  sourceStation: Station;
  destinationStation: Station;
  departureTime: string;
  arrivalTime: string;
  passengers: BookingPassenger[];
  payment: PaymentRecord | null;
  cancellation: CancellationRecord | null;
  canManage?: boolean;
}

export interface UserProfile {
  id: number;
  email: string;
  fullName: string;
  phone: string;
  role: string;
  favoriteRoutes?: { from: string; to: string }[];
  recentSearches?: { from: string; to: string; date: string }[];
}

export interface UserNotification {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface SavedPassenger {
  id: number;
  fullName: string;
  age: number;
  gender: string;
  berthPreference: string;
  seatPreference: string;
}
