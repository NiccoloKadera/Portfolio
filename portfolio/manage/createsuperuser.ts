// Like Django's `manage.py createsuperuser`.
// Usage: yarn createsuperuser
// Asks username, email, first/last name and password, creates the user and makes it an admin.
// If that user already exists, it only promotes it to admin.
import "dotenv/config";
import readline from "node:readline/promises";
import { Writable } from "node:stream";
import { auth } from "../src/lib/auth";
import { prisma } from "../src/lib/prisma";

// Output stream that can be muted, to hide passwords while typing (like getpass)
let muted = false;
const output = new Writable({
  write(chunk, _encoding, callback) {
    if (!muted) process.stdout.write(chunk);
    callback();
  },
});
const rl = readline.createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });

// The async iterator queues input lines, so piped input works too
const lines = rl[Symbol.asyncIterator]();

async function ask(question: string, hidden = false): Promise<string> {
  process.stdout.write(question);
  muted = hidden; // the terminal echoes typed characters through `output`
  const { value, done } = await lines.next();
  muted = false;
  if (hidden || !process.stdin.isTTY) process.stdout.write("\n");
  if (done) throw new Error("No input.");
  return String(value).trim();
}

async function main() {
  const username = (await ask("Username: ")).toLowerCase();
  if (!/^[a-z0-9_.]{3,30}$/.test(username))
    throw new Error("Username: 3-30 characters, letters, numbers, _ and . only.");

  const email = (await ask("Email: ")).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Invalid email.");

  const existing = await prisma.user.findFirst({ where: { OR: [{ email }, { username }] } });
  if (existing) {
    if (existing.email !== email || existing.username !== username)
      throw new Error("Email or username already used by another user.");
    await prisma.user.update({ where: { id: existing.id }, data: { isAdmin: true } });
    console.log(`User ${username} already exists: promoted to admin.`);
    return;
  }

  const firstName = await ask("First name: ");
  if (!firstName) throw new Error("First name is required.");
  const lastName = (await ask("Last name: ")) || undefined;

  const password = await ask("Password: ", true);
  const confirm = await ask("Password (again): ", true);
  if (password !== confirm) throw new Error("Passwords don't match.");
  if (password.length < 8) throw new Error("Password must be at least 8 characters.");

  // Goes through Better Auth so the password is hashed the same way as a normal sign-up.
  // `name` is Better Auth's field, stored in the firstName column.
  const { user } = await auth.api.signUpEmail({
    body: { email, password, name: firstName, lastName, username },
  });
  await prisma.user.update({ where: { id: user.id }, data: { isAdmin: true } });
  console.log(`Superuser ${username} created.`);
}

main()
  .catch((err) => {
    console.error(`Error: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  })
  .finally(() => {
    rl.close();
    return prisma.$disconnect();
  });
