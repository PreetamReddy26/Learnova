import raw from "./accounts.json"

export const accounts = raw
export type Role = "student" | "student2" | "parent" | "teacher"

export const credentials = (role: Role) => ({
  email: accounts[role].email,
  password: accounts.password,
})

export const storageStatePath = (role: Role) => `tests/.auth/${role}.json`

/** A unique throwaway address so sign-up tests never collide with each other or with seeded users. */
export const uniqueEmail = (label: string) =>
  `e2e.${label}.${Date.now()}.${Math.floor(Math.random() * 1e4)}@mailinator.com`
