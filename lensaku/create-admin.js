
"use strict";

const bcrypt = require("bcryptjs");
const db = require("./db");
const readline = require("readline/promises");

async function main() {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    try {
        const username = (
            await rl.question("Username admin: ")
        ).trim();

        const password = await rl.question("Password admin: ");

        if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) {
            throw new Error(
                "Username harus 3-50 karakter, huruf, angka, atau underscore."
            );
        }

        if (password.length < 8) {
            throw new Error(
                "Password minimal 8 karakter."
            );
        }

        const passwordHash = await bcrypt.hash(password, 12);

        await db.execute(
            "INSERT INTO admins (username, password_hash) VALUES (?, ?)",
            [username, passwordHash]
        );

        console.log("Akun admin berhasil dibuat.");
    } finally {
        rl.close();
        await db.end();
    }
}

main().catch((error) => {
    console.error("Gagal membuat admin:", error.message);
    process.exitCode = 1;
});
