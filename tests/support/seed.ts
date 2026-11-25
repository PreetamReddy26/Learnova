import { readFileSync } from "node:fs"
import path from "node:path"

export interface SeedData {
  ids: { student: string; student2: string; parent: string; teacher: string }
  subjectId: string
  classId: string
  classCode: string
  unsubmittedQuizId: string
  submittedQuizId: string
}

/**
 * IDs written by `npm run seed:test`. Read lazily (not imported as JSON) because the
 * file is generated and gitignored, so a static import would break type-checking on
 * a fresh checkout before the seed has run.
 */
export const seed: SeedData = new Proxy({} as SeedData, {
  get(_target, key) {
    const file = path.resolve(__dirname, "../.auth/seed.json")
    let data: SeedData
    try {
      data = JSON.parse(readFileSync(file, "utf8"))
    } catch {
      throw new Error("tests/.auth/seed.json is missing. Run `npm run seed:test` first.")
    }
    return data[key as keyof SeedData]
  },
})
