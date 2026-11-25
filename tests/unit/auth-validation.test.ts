import { describe, expect, it } from "vitest"
import { SignupSchema, UpdatePasswordSchema, LoginSchema } from "@/lib/validations/auth"

describe("UpdatePasswordSchema", () => {
  it("accepts matching passwords that meet the rules", () => {
    expect(
      UpdatePasswordSchema.safeParse({ password: "abcdefg1", confirmPassword: "abcdefg1" }).success
    ).toBe(true)
  })

  it("rejects mismatched confirmation and points the error at the confirm field", () => {
    const result = UpdatePasswordSchema.safeParse({
      password: "abcdefg1",
      confirmPassword: "abcdefg2",
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(["confirmPassword"])
      expect(result.error.issues[0].message).toBe("Passwords don't match.")
    }
  })

  it("rejects short and digit-less passwords", () => {
    expect(
      UpdatePasswordSchema.safeParse({ password: "abc1", confirmPassword: "abc1" }).success
    ).toBe(false)
    expect(
      UpdatePasswordSchema.safeParse({ password: "abcdefgh", confirmPassword: "abcdefgh" }).success
    ).toBe(false)
  })
})

describe("SignupSchema", () => {
  const valid = {
    fullName: "Asha Rao",
    email: "asha@school.in",
    password: "secret123",
    phone: "9876543210",
    role: "student",
  }

  it("accepts a valid student", () => {
    expect(SignupSchema.safeParse(valid).success).toBe(true)
  })

  it("does not allow an admin role to be requested at sign-up", () => {
    expect(SignupSchema.safeParse({ ...valid, role: "admin" }).success).toBe(false)
  })

  it("trims whitespace around the name and email", () => {
    const parsed = SignupSchema.parse({
      ...valid,
      fullName: "  Asha Rao  ",
      email: "asha@school.in ",
    })
    expect(parsed.fullName).toBe("Asha Rao")
    expect(parsed.email).toBe("asha@school.in")
  })
})

describe("LoginSchema", () => {
  it("requires a password", () => {
    expect(LoginSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false)
  })
})
