import { z } from "zod";
const key = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const name = z.string().trim().min(1).max(100);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const employeeSchema = z
  .object({
    name,
    email: z.email().max(254),
    departmentId: key.nullable().default(null),
    role: z.enum(["admin", "employee"]).default("employee"),
    active: z.boolean().default(true),
    designation: z.string().trim().max(100).default(""),
  })
  .strict();
export const employeePatch = z
  .object({
    name,
    departmentId: key.nullable(),
    role: z.enum(["admin", "employee"]),
    active: z.boolean(),
    designation: z.string().trim().max(100),
  })
  .partial()
  .strict();
export const profileSchema = z
  .object({ name, designation: z.string().trim().max(100) })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length);
export const departmentSchema = z
  .object({
    name,
    minimumStaffing: z.number().int().min(0).max(10000).default(0),
    active: z.boolean().default(true),
  })
  .strict();
export const leaveTypeSchema = z
  .object({
    name,
    code: z.string().regex(/^[A-Z][A-Z0-9_]{0,15}$/),
    yearlyQuota: z.number().int().min(0).max(366),
    paid: z.boolean().default(true),
    active: z.boolean().default(true),
  })
  .strict();
export const leaveSchema = z
  .object({
    leaveTypeCode: z.string().regex(/^[A-Z][A-Z0-9_]{0,15}$/),
    leaveStartDate: date,
    leaveEndDate: date,
    reason: z.string().trim().min(10).max(1000),
  })
  .strict();
export const reasonSchema = z
  .object({ reason: z.string().trim().min(10).max(1000) })
  .strict();
export const actionSchema = z
  .object({ remarks: z.string().trim().max(500).default("") })
  .strict();
export const balanceSchema = z
  .object({
    leaves: z
      .array(
        z
          .object({
            leaveTypeCode: z.string().regex(/^[A-Z][A-Z0-9_]{0,15}$/),
            allocated: z.number().int().min(0).max(366),
            balance: z.number().int().min(0).max(366),
          })
          .strict()
          .refine(
            (v) => v.balance <= v.allocated,
            "Balance exceeds allocation",
          ),
      )
      .min(1)
      .max(30),
  })
  .strict()
  .refine(
    (v) =>
      new Set(v.leaves.map((l) => l.leaveTypeCode)).size === v.leaves.length,
    "Duplicate leave types",
  );
export const settingsSchema = z
  .object({
    name,
    timeZone: z.string().refine((v) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }, "Invalid time zone"),
    workingDays: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .refine((v) => new Set(v).size === v.length, "Duplicate working days"),
  })
  .strict();

export const departmentPatch = z
  .object({
    name,
    minimumStaffing: z.number().int().min(0).max(10000),
    active: z.boolean(),
  })
  .partial()
  .strict();
export const leaveTypePatch = z
  .object({
    name,
    yearlyQuota: z.number().int().min(0).max(366),
    active: z.boolean(),
  })
  .partial()
  .strict();
