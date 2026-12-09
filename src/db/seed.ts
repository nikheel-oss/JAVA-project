import { count } from 'drizzle-orm';
import { db } from './index.ts';
import {
  coaches,
  fareRules,
  seats,
  stations,
  trainRoutes,
  trainSchedules,
  trains,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

function generateSeatsForCoach(coachId: number, travelClass: string, totalSeats: number) {
  const result: { coachId: number; seatNumber: number; berthType: string; isWindow: boolean }[] = [];
  for (let i = 1; i <= totalSeats; i++) {
    let berthType = 'WS';
    let isWindow = false;
    if (travelClass === 'SL' || travelClass === '3A') {
      const mod = (i - 1) % 8;
      if (mod === 0 || mod === 3) {
        berthType = 'LB';
        isWindow = true;
      } else if (mod === 1 || mod === 4) {
        berthType = 'MB';
      } else if (mod === 2 || mod === 5) {
        berthType = 'UB';
      } else if (mod === 6) {
        berthType = 'SL';
        isWindow = true;
      } else {
        berthType = 'SU';
        isWindow = true;
      }
    } else if (travelClass === '2A') {
      const mod = (i - 1) % 6;
      if (mod === 0 || mod === 2) {
        berthType = 'LB';
        isWindow = true;
      } else if (mod === 1 || mod === 3) {
        berthType = 'UB';
      } else if (mod === 4) {
        berthType = 'SL';
        isWindow = true;
      } else {
        berthType = 'SU';
        isWindow = true;
      }
    } else if (travelClass === '1A') {
      const mod = (i - 1) % 4;
      if (mod === 0 || mod === 2) {
        berthType = 'LB';
        isWindow = true;
      } else {
        berthType = 'UB';
      }
    } else {
      // CC (3 + 2 seating)
      const mod = (i - 1) % 5;
      if (mod === 0 || mod === 4) {
        berthType = 'WS';
        isWindow = true;
      } else if (mod === 1) {
        berthType = 'MS';
      } else {
        berthType = 'AS';
      }
    }
    result.push({ coachId, seatNumber: i, berthType, isWindow });
  }
  return result;
}

export async function ensureDatabaseSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const [{ value: stationCount }] = await db.select({ value: count() }).from(stations);
      if (stationCount > 0) {
        return;
      }

      // 1. Seed Fare Rules
      await db
        .insert(fareRules)
        .values([
          {
            travelClass: '1A',
            className: 'AC First Class',
            baseFare: 450,
            perKmRate: 3.8,
            reservationCharge: 60,
            superfastCharge: 75,
            gstPercent: 5,
            convenienceFee: 35.4,
            cancellationFeePercent: 25,
          },
          {
            travelClass: '2A',
            className: 'AC 2 Tier',
            baseFare: 280,
            perKmRate: 2.35,
            reservationCharge: 50,
            superfastCharge: 45,
            gstPercent: 5,
            convenienceFee: 35.4,
            cancellationFeePercent: 20,
          },
          {
            travelClass: '3A',
            className: 'AC 3 Tier',
            baseFare: 190,
            perKmRate: 1.65,
            reservationCharge: 40,
            superfastCharge: 45,
            gstPercent: 5,
            convenienceFee: 23.6,
            cancellationFeePercent: 15,
          },
          {
            travelClass: 'SL',
            className: 'Sleeper Class',
            baseFare: 80,
            perKmRate: 0.65,
            reservationCharge: 20,
            superfastCharge: 30,
            gstPercent: 0,
            convenienceFee: 17.7,
            cancellationFeePercent: 15,
          },
          {
            travelClass: 'CC',
            className: 'AC Chair Car',
            baseFare: 150,
            perKmRate: 1.55,
            reservationCharge: 40,
            superfastCharge: 45,
            gstPercent: 5,
            convenienceFee: 23.6,
            cancellationFeePercent: 15,
          },
        ])
        .onConflictDoNothing();

      // 2. Seed Stations
      const stationSeeds = [
        { code: 'NDLS', name: 'New Delhi', city: 'New Delhi', state: 'Delhi', zone: 'NR', platforms: 16, latitude: 28.6429, longitude: 77.2191 },
        { code: 'MMCT', name: 'Mumbai Central', city: 'Mumbai', state: 'Maharashtra', zone: 'WR', platforms: 9, latitude: 18.969, longitude: 72.8193 },
        { code: 'CSMT', name: 'Chhatrapati Shivaji Maharaj Terminus', city: 'Mumbai', state: 'Maharashtra', zone: 'CR', platforms: 18, latitude: 18.9398, longitude: 72.8355 },
        { code: 'HWH', name: 'Howrah Junction', city: 'Kolkata', state: 'West Bengal', zone: 'ER', platforms: 23, latitude: 22.5839, longitude: 88.3426 },
        { code: 'MAS', name: 'MGR Chennai Central', city: 'Chennai', state: 'Tamil Nadu', zone: 'SR', platforms: 12, latitude: 13.0827, longitude: 80.275 },
        { code: 'SBC', name: 'KSR Bengaluru City', city: 'Bengaluru', state: 'Karnataka', zone: 'SWR', platforms: 10, latitude: 12.9784, longitude: 77.5714 },
        { code: 'BPL', name: 'Bhopal Junction', city: 'Bhopal', state: 'Madhya Pradesh', zone: 'WCR', platforms: 6, latitude: 23.2673, longitude: 77.413 },
        { code: 'JP', name: 'Jaipur Junction', city: 'Jaipur', state: 'Rajasthan', zone: 'NWR', platforms: 7, latitude: 26.9196, longitude: 75.788 },
        { code: 'ADI', name: 'Ahmedabad Junction', city: 'Ahmedabad', state: 'Gujarat', zone: 'WR', platforms: 12, latitude: 23.0268, longitude: 72.6009 },
        { code: 'PUNE', name: 'Pune Junction', city: 'Pune', state: 'Maharashtra', zone: 'CR', platforms: 6, latitude: 18.5289, longitude: 73.8744 },
        { code: 'HYB', name: 'Hyderabad Deccan', city: 'Hyderabad', state: 'Telangana', zone: 'SCR', platforms: 6, latitude: 17.3923, longitude: 78.4682 },
        { code: 'LKO', name: 'Lucknow Charbagh', city: 'Lucknow', state: 'Uttar Pradesh', zone: 'NR', platforms: 9, latitude: 26.8318, longitude: 80.9191 },
        { code: 'PNBE', name: 'Patna Junction', city: 'Patna', state: 'Bihar', zone: 'ECR', platforms: 10, latitude: 25.6029, longitude: 85.1376 },
        { code: 'CNB', name: 'Kanpur Central', city: 'Kanpur', state: 'Uttar Pradesh', zone: 'NCR', platforms: 10, latitude: 26.4539, longitude: 80.3511 },
        { code: 'AGC', name: 'Agra Cantt', city: 'Agra', state: 'Uttar Pradesh', zone: 'NCR', platforms: 6, latitude: 27.1583, longitude: 77.9897 },
        { code: 'BRC', name: 'Vadodara Junction', city: 'Vadodara', state: 'Gujarat', zone: 'WR', platforms: 7, latitude: 22.3108, longitude: 73.1808 },
      ];

      const insertedStations = await db.insert(stations).values(stationSeeds).returning();
      const stByCode = new Map(insertedStations.map((s) => [s.code, s]));

      const trainConfigs = [
        {
          trainNumber: '12952',
          name: 'Western Rajdhani Express (Demo)',
          trainType: 'Rajdhani',
          src: 'NDLS',
          dst: 'MMCT',
          dep: '16:55',
          arr: '08:35',
          durationMinutes: 940,
          distanceKm: 1384,
          operatingDays: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
          stops: [
            { code: 'NDLS', arr: '16:55', dep: '16:55', halt: 0, dist: 0, plat: '3', day: 1 },
            { code: 'AGC', arr: '18:52', dep: '18:55', halt: 3, dist: 195, plat: '1', day: 1 },
            { code: 'BPL', arr: '23:10', dep: '23:18', halt: 8, dist: 701, plat: '2', day: 1 },
            { code: 'BRC', arr: '03:50', dep: '04:00', halt: 10, dist: 992, plat: '1', day: 2 },
            { code: 'MMCT', arr: '08:35', dep: '08:35', halt: 0, dist: 1384, plat: '1', day: 2 },
          ],
          coaches: [
            { code: 'H1', cls: '1A', seats: 16 },
            { code: 'A1', cls: '2A', seats: 24 },
            { code: 'A2', cls: '2A', seats: 24 },
            { code: 'B1', cls: '3A', seats: 32 },
            { code: 'B2', cls: '3A', seats: 32 },
          ],
        },
        {
          trainNumber: '12951',
          name: 'Mumbai-Delhi Rajdhani (Demo)',
          trainType: 'Rajdhani',
          src: 'MMCT',
          dst: 'NDLS',
          dep: '17:00',
          arr: '08:32',
          durationMinutes: 932,
          distanceKm: 1384,
          operatingDays: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
          stops: [
            { code: 'MMCT', arr: '17:00', dep: '17:00', halt: 0, dist: 0, plat: '2', day: 1 },
            { code: 'BRC', arr: '21:15', dep: '21:25', halt: 10, dist: 392, plat: '3', day: 1 },
            { code: 'BPL', arr: '02:05', dep: '02:13', halt: 8, dist: 683, plat: '1', day: 2 },
            { code: 'AGC', arr: '06:22', dep: '06:25', halt: 3, dist: 1189, plat: '2', day: 2 },
            { code: 'NDLS', arr: '08:32', dep: '08:32', halt: 0, dist: 1384, plat: '5', day: 2 },
          ],
          coaches: [
            { code: 'H1', cls: '1A', seats: 16 },
            { code: 'A1', cls: '2A', seats: 24 },
            { code: 'B1', cls: '3A', seats: 32 },
            { code: 'B2', cls: '3A', seats: 32 },
          ],
        },
        {
          trainNumber: '20902',
          name: 'Vande Bharat Coastal Express (Demo)',
          trainType: 'Vande Bharat',
          src: 'MMCT',
          dst: 'ADI',
          dep: '06:00',
          arr: '11:25',
          durationMinutes: 325,
          distanceKm: 492,
          operatingDays: 'Mon,Tue,Wed,Thu,Fri,Sat',
          stops: [
            { code: 'MMCT', arr: '06:00', dep: '06:00', halt: 0, dist: 0, plat: '4', day: 1 },
            { code: 'BRC', arr: '10:02', dep: '10:05', halt: 3, dist: 392, plat: '1', day: 1 },
            { code: 'ADI', arr: '11:25', dep: '11:25', halt: 0, dist: 492, plat: '1', day: 1 },
          ],
          coaches: [
            { code: 'E1', cls: '1A', seats: 16 },
            { code: 'C1', cls: 'CC', seats: 40 },
            { code: 'C2', cls: 'CC', seats: 40 },
            { code: 'C3', cls: 'CC', seats: 40 },
          ],
        },
        {
          trainNumber: '12002',
          name: 'Shatabdi Heritage Express (Demo)',
          trainType: 'Shatabdi',
          src: 'NDLS',
          dst: 'BPL',
          dep: '06:00',
          arr: '14:25',
          durationMinutes: 505,
          distanceKm: 701,
          operatingDays: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
          stops: [
            { code: 'NDLS', arr: '06:00', dep: '06:00', halt: 0, dist: 0, plat: '1', day: 1 },
            { code: 'AGC', arr: '07:50', dep: '07:55', halt: 5, dist: 195, plat: '1', day: 1 },
            { code: 'BPL', arr: '14:25', dep: '14:25', halt: 0, dist: 701, plat: '1', day: 1 },
          ],
          coaches: [
            { code: 'E1', cls: '1A', seats: 16 },
            { code: 'C1', cls: 'CC', seats: 40 },
            { code: 'C2', cls: 'CC', seats: 40 },
          ],
        },
        {
          trainNumber: '12302',
          name: 'Eastern Horizon Rajdhani (Demo)',
          trainType: 'Rajdhani',
          src: 'NDLS',
          dst: 'HWH',
          dep: '16:50',
          arr: '09:55',
          durationMinutes: 1025,
          distanceKm: 1447,
          operatingDays: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
          stops: [
            { code: 'NDLS', arr: '16:50', dep: '16:50', halt: 0, dist: 0, plat: '8', day: 1 },
            { code: 'CNB', arr: '21:30', dep: '21:35', halt: 5, dist: 440, plat: '2', day: 1 },
            { code: 'PNBE', arr: '03:15', dep: '03:25', halt: 10, dist: 998, plat: '1', day: 2 },
            { code: 'HWH', arr: '09:55', dep: '09:55', halt: 0, dist: 1447, plat: '9', day: 2 },
          ],
          coaches: [
            { code: 'H1', cls: '1A', seats: 16 },
            { code: 'A1', cls: '2A', seats: 24 },
            { code: 'B1', cls: '3A', seats: 32 },
            { code: 'B2', cls: '3A', seats: 32 },
          ],
        },
        {
          trainNumber: '12628',
          name: 'Southern Star Superfast (Demo)',
          trainType: 'Superfast',
          src: 'NDLS',
          dst: 'SBC',
          dep: '20:20',
          arr: '12:40',
          durationMinutes: 2420,
          distanceKm: 2368,
          operatingDays: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
          stops: [
            { code: 'NDLS', arr: '20:20', dep: '20:20', halt: 0, dist: 0, plat: '6', day: 1 },
            { code: 'AGC', arr: '22:45', dep: '22:50', halt: 5, dist: 195, plat: '3', day: 1 },
            { code: 'BPL', arr: '06:00', dep: '06:10', halt: 10, dist: 701, plat: '4', day: 2 },
            { code: 'HYB', arr: '22:15', dep: '22:30', halt: 15, dist: 1678, plat: '1', day: 2 },
            { code: 'SBC', arr: '12:40', dep: '12:40', halt: 0, dist: 2368, plat: '3', day: 3 },
          ],
          coaches: [
            { code: 'A1', cls: '2A', seats: 24 },
            { code: 'B1', cls: '3A', seats: 32 },
            { code: 'B2', cls: '3A', seats: 32 },
            { code: 'S1', cls: 'SL', seats: 40 },
            { code: 'S2', cls: 'SL', seats: 40 },
          ],
        },
        {
          trainNumber: '12124',
          name: 'Deccan Queen Express (Demo)',
          trainType: 'Express',
          src: 'PUNE',
          dst: 'CSMT',
          dep: '07:15',
          arr: '10:25',
          durationMinutes: 190,
          distanceKm: 192,
          operatingDays: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
          stops: [
            { code: 'PUNE', arr: '07:15', dep: '07:15', halt: 0, dist: 0, plat: '1', day: 1 },
            { code: 'CSMT', arr: '10:25', dep: '10:25', halt: 0, dist: 192, plat: '7', day: 1 },
          ],
          coaches: [
            { code: 'C1', cls: 'CC', seats: 40 },
            { code: 'C2', cls: 'CC', seats: 40 },
            { code: 'S1', cls: 'SL', seats: 40 },
          ],
        },
        {
          trainNumber: '12608',
          name: 'Coromandel Valley Express (Demo)',
          trainType: 'Superfast',
          src: 'SBC',
          dst: 'MAS',
          dep: '06:20',
          arr: '12:15',
          durationMinutes: 355,
          distanceKm: 362,
          operatingDays: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
          stops: [
            { code: 'SBC', arr: '06:20', dep: '06:20', halt: 0, dist: 0, plat: '5', day: 1 },
            { code: 'MAS', arr: '12:15', dep: '12:15', halt: 0, dist: 362, plat: '4', day: 1 },
          ],
          coaches: [
            { code: 'C1', cls: 'CC', seats: 40 },
            { code: 'B1', cls: '3A', seats: 32 },
            { code: 'S1', cls: 'SL', seats: 40 },
          ],
        },
        {
          trainNumber: '12958',
          name: 'Aravalli Night Express (Demo)',
          trainType: 'Superfast',
          src: 'NDLS',
          dst: 'ADI',
          dep: '19:35',
          arr: '09:30',
          durationMinutes: 835,
          distanceKm: 934,
          operatingDays: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
          stops: [
            { code: 'NDLS', arr: '19:35', dep: '19:35', halt: 0, dist: 0, plat: '7', day: 1 },
            { code: 'JP', arr: '00:25', dep: '00:35', halt: 10, dist: 308, plat: '2', day: 2 },
            { code: 'ADI', arr: '09:30', dep: '09:30', halt: 0, dist: 934, plat: '3', day: 2 },
          ],
          coaches: [
            { code: 'A1', cls: '2A', seats: 24 },
            { code: 'B1', cls: '3A', seats: 32 },
            { code: 'S1', cls: 'SL', seats: 40 },
            { code: 'S2', cls: 'SL', seats: 40 },
          ],
        },
        {
          trainNumber: '12420',
          name: 'Gomti Corridor Express (Demo)',
          trainType: 'Express',
          src: 'NDLS',
          dst: 'LKO',
          dep: '12:20',
          arr: '21:35',
          durationMinutes: 555,
          distanceKm: 511,
          operatingDays: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
          stops: [
            { code: 'NDLS', arr: '12:20', dep: '12:20', halt: 0, dist: 0, plat: '4', day: 1 },
            { code: 'CNB', arr: '19:00', dep: '19:10', halt: 10, dist: 440, plat: '4', day: 1 },
            { code: 'LKO', arr: '21:35', dep: '21:35', halt: 0, dist: 511, plat: '1', day: 1 },
          ],
          coaches: [
            { code: 'C1', cls: 'CC', seats: 40 },
            { code: 'B1', cls: '3A', seats: 32 },
            { code: 'S1', cls: 'SL', seats: 40 },
          ],
        },
      ];

      const today = new Date();
      const dateStrings: string[] = [];
      for (let d = 0; d < 7; d++) {
        const dt = new Date(today);
        dt.setDate(today.getDate() + d);
        dateStrings.push(dt.toISOString().slice(0, 10));
      }

      for (const cfg of trainConfigs) {
        const srcSt = stByCode.get(cfg.src)!;
        const dstSt = stByCode.get(cfg.dst)!;

        const [insertedTrain] = await db
          .insert(trains)
          .values({
            trainNumber: cfg.trainNumber,
            name: cfg.name,
            trainType: cfg.trainType,
            sourceStationId: srcSt.id,
            destinationStationId: dstSt.id,
            departureTime: cfg.dep,
            arrivalTime: cfg.arr,
            durationMinutes: cfg.durationMinutes,
            distanceKm: cfg.distanceKm,
            operatingDays: cfg.operatingDays,
            isActive: true,
            isDemoData: true,
          })
          .returning();

        // Insert stops
        const routeValues = cfg.stops.map((st, idx) => ({
          trainId: insertedTrain.id,
          stationId: stByCode.get(st.code)!.id,
          stopOrder: idx + 1,
          arrivalTime: st.arr,
          departureTime: st.dep,
          haltMinutes: st.halt,
          distanceFromSourceKm: st.dist,
          platformNumber: st.plat,
          dayNumber: st.day,
        }));
        await db.insert(trainRoutes).values(routeValues);

        // Insert coaches & seats
        for (let cIdx = 0; cIdx < cfg.coaches.length; cIdx++) {
          const coachCfg = cfg.coaches[cIdx];
          const [insertedCoach] = await db
            .insert(coaches)
            .values({
              trainId: insertedTrain.id,
              coachCode: coachCfg.code,
              travelClass: coachCfg.cls,
              totalSeats: coachCfg.seats,
              coachOrder: cIdx + 1,
            })
            .returning();

          const seatValues = generateSeatsForCoach(insertedCoach.id, coachCfg.cls, coachCfg.seats);
          await db.insert(seats).values(seatValues);
        }

        // Insert schedules for next 7 days
        const scheduleValues = dateStrings.map((dateStr, idx) => ({
          trainId: insertedTrain.id,
          journeyDate: dateStr,
          status: idx === 0 && cfg.trainNumber === '12628' ? 'Delayed' : 'On Time',
          delayMinutes: idx === 0 && cfg.trainNumber === '12628' ? 18 : 0,
          currentStationCode: cfg.stops[Math.min(1, cfg.stops.length - 1)].code,
        }));
        await db.insert(trainSchedules).values(scheduleValues).onConflictDoNothing();
      }
    } catch (err) {
      console.error('Database seed error:', err);
      seedPromise = null;
      throw err;
    }
  })();

  return seedPromise;
}

export { generateSeatsForCoach };
