import type { SQLiteDatabase } from "expo-sqlite";

import { withExclusiveTransaction } from "../database/database";
import type { LeaveRequestRow, WeeklyAvailabilityRow } from "../database/tables";
import type { LeaveRequest, LeaveRequestRecord, LeaveRequestStatus, LeaveType, WeeklyAvailability } from "../types/bms";

export class AvailabilityRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  /** The user's saved weekly availability, or null if they have never saved one. */
  async getWeekly(userId: string): Promise<WeeklyAvailability | null> {
    const row = await this.db.getFirstAsync<WeeklyAvailabilityRow>(
      "SELECT * FROM weekly_availability WHERE userId = ?",
      userId,
    );
    if (!row) return null;
    return {
      MONDAY: row.monday === 1,
      TUESDAY: row.tuesday === 1,
      WEDNESDAY: row.wednesday === 1,
      THURSDAY: row.thursday === 1,
      FRIDAY: row.friday === 1,
      SATURDAY: row.saturday === 1,
      SUNDAY: row.sunday === 1,
    };
  }

  async saveWeekly(
    userId: string,
    a: WeeklyAvailability,
    updatedAt = new Date().toISOString(),
    syncPending = true,
  ): Promise<void> {
    try {
      await withExclusiveTransaction(this.db, async (transaction) => {
        await transaction.runAsync(
          `INSERT INTO weekly_availability
            (userId, monday, tuesday, wednesday, thursday, friday, saturday, sunday, updatedAt, syncPending)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(userId) DO UPDATE SET
             monday = excluded.monday,
             tuesday = excluded.tuesday,
             wednesday = excluded.wednesday,
             thursday = excluded.thursday,
             friday = excluded.friday,
             saturday = excluded.saturday,
             sunday = excluded.sunday,
             updatedAt = excluded.updatedAt,
             syncPending = excluded.syncPending`,
          userId,
          a.MONDAY ? 1 : 0,
          a.TUESDAY ? 1 : 0,
          a.WEDNESDAY ? 1 : 0,
          a.THURSDAY ? 1 : 0,
          a.FRIDAY ? 1 : 0,
          a.SATURDAY ? 1 : 0,
          a.SUNDAY ? 1 : 0,
          updatedAt,
          syncPending ? 1 : 0,
        );
      });
    } catch (error) {
      console.error(`[SQLite] Failed to save weekly availability for ${userId}`, error);
      throw error;
    }
  }

  async getPendingWeekly(userId: string): Promise<WeeklyAvailability | null> {
    const row = await this.db.getFirstAsync<WeeklyAvailabilityRow>(
      "SELECT * FROM weekly_availability WHERE userId = ? AND syncPending = 1",
      userId,
    );
    if (!row) return null;
    return {
      MONDAY: row.monday === 1,
      TUESDAY: row.tuesday === 1,
      WEDNESDAY: row.wednesday === 1,
      THURSDAY: row.thursday === 1,
      FRIDAY: row.friday === 1,
      SATURDAY: row.saturday === 1,
      SUNDAY: row.sunday === 1,
    };
  }

  async markWeeklySynced(userId: string): Promise<void> {
    await withExclusiveTransaction(this.db, async (transaction) => {
      await transaction.runAsync("UPDATE weekly_availability SET syncPending = 0 WHERE userId = ?", userId);
    });
  }

  async deleteWeekly(userId: string): Promise<void> {
    await withExclusiveTransaction(this.db, async (transaction) => {
      await transaction.runAsync("DELETE FROM weekly_availability WHERE userId = ?", userId);
    });
  }

  /** The user's leave requests, oldest first. */
  async getLeaveRequests(userId: string): Promise<LeaveRequestRecord[]> {
    const rows = await this.db.getAllAsync<LeaveRequestRow>(
      "SELECT * FROM leave_requests WHERE userId = ? ORDER BY submittedAt DESC",
      userId,
    );
    return rows.map((row) => ({
      id: row.id,
      submittedAt: row.submittedAt,
      leaveType: row.leaveType as LeaveType,
      startDate: row.startDate,
      endDate: row.endDate,
      reason: row.reason,
      status: row.status as LeaveRequestStatus,
      syncPending: row.syncPending === 1,
      decisionReason: row.decisionReason,
    }));
  }

  async upsertServerLeaveRequest(userId: string, request: LeaveRequestRecord): Promise<void> {
    await withExclusiveTransaction(this.db, async (transaction) => {
      await transaction.runAsync(
        `INSERT INTO leave_requests
          (id, userId, leaveType, startDate, endDate, reason, submittedAt, syncPending, status, decisionReason)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           userId = excluded.userId,
           leaveType = excluded.leaveType,
           startDate = excluded.startDate,
           endDate = excluded.endDate,
           reason = excluded.reason,
           submittedAt = excluded.submittedAt,
           syncPending = 0,
           status = excluded.status,
           decisionReason = excluded.decisionReason`,
        request.id,
        userId,
        request.leaveType,
        request.startDate,
        request.endDate,
        request.reason,
        request.submittedAt,
        request.status,
        request.decisionReason,
      );
    });
  }

  /** Store a leave request and queue it for upload. Returns the local id. */
  async insertLeaveRequest(userId: string, request: LeaveRequest, syncPending = true, id = randomUuid()): Promise<string> {
    const submittedAt = request.submittedAt ?? new Date().toISOString();
    try {
      await withExclusiveTransaction(this.db, async (transaction) => {
        await transaction.runAsync(
          `INSERT INTO leave_requests (id, userId, leaveType, startDate, endDate, reason, submittedAt, syncPending)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          id,
          userId,
          request.leaveType,
          request.startDate,
          request.endDate,
          request.reason,
          submittedAt,
          syncPending ? 1 : 0,
        );
      });
      return id;
    } catch (error) {
      console.error(`[SQLite] Failed to save leave request for ${userId}`, error);
      throw error;
    }
  }

  async getPendingLeaveRequests(userId: string): Promise<Array<{ id: string; request: LeaveRequest }>> {
    const rows = await this.db.getAllAsync<LeaveRequestRow>(
      "SELECT * FROM leave_requests WHERE userId = ? AND syncPending = 1 ORDER BY submittedAt ASC",
      userId,
    );
    return rows.map((row) => ({
      id: row.id,
      request: {
        submittedAt: row.submittedAt,
        leaveType: row.leaveType as LeaveType,
        startDate: row.startDate,
        endDate: row.endDate,
        reason: row.reason,
      },
    }));
  }

  async markLeaveSynced(id: string): Promise<void> {
    await withExclusiveTransaction(this.db, async (transaction) => {
      await transaction.runAsync("UPDATE leave_requests SET syncPending = 0 WHERE id = ?", id);
    });
  }

  async deleteLeaveRequest(id: string): Promise<void> {
    await withExclusiveTransaction(this.db, async (transaction) => {
      await transaction.runAsync("DELETE FROM leave_requests WHERE id = ?", id);
    });
  }
}

function randomUuid(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const value = Math.floor(Math.random() * 16);
    return (character === "x" ? value : (value & 0x3) | 0x8).toString(16);
  });
}
