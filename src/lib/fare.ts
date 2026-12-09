export interface FareRuleRow {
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

export function calculateAuthoritativeFare(
  rule: FareRuleRow,
  distanceKm: number,
  passengerCount: number,
  isSuperfast: boolean
): FareBreakdown {
  const safeDistance = Math.max(50, Math.round(distanceKm));
  const count = Math.max(1, Math.min(6, Math.round(passengerCount)));

  const baseFare = Math.round(rule.baseFare * count * 100) / 100;
  const distanceFare = Math.round(safeDistance * rule.perKmRate * count * 100) / 100;
  const classCharge = Math.round((isSuperfast ? rule.superfastCharge : 0) * count * 100) / 100;
  const reservationCharge = Math.round(rule.reservationCharge * count * 100) / 100;

  const subtotal = baseFare + distanceFare + classCharge + reservationCharge;
  const taxAmount = Math.round(subtotal * (rule.gstPercent / 100) * 100) / 100;
  const convenienceFee = Math.round(rule.convenienceFee * 100) / 100;
  const totalFare = Math.round((subtotal + taxAmount + convenienceFee) * 100) / 100;

  return {
    passengerCount: count,
    distanceKm: safeDistance,
    perPassengerBase: Math.round((subtotal / count) * 100) / 100,
    baseFare,
    distanceFare,
    classCharge,
    reservationCharge,
    taxAmount,
    convenienceFee,
    totalFare,
  };
}
