"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { signIn } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/lib/auth/session";
import { userCreateSchema, userUpdateSchema } from "@/types/schemas/user";
import {
  inviteUser,
  updateUser,
  deactivateUser,
  deleteUser,
  changeRole,
} from "@/services/user.service";
import { sendEmail } from "@/services/email.service";
import {
  generateMagicLinkUrl,
  getMagicLinkExpirationHours,
} from "@/lib/auth/magic-link";
import type { UserRole } from "@prisma/client";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Resolve the current session and assert the caller is an ADMIN.
 * Throws a plain Error (shown as form error) if unauthorised.
 */
async function requireAdmin() {
  const session = await getServerSession();
  if (!session?.user?.role || session.user.role !== "ADMIN") {
    throw new Error("Unauthorised: ADMIN role required.");
  }
  return session.user;
}

// ---------------------------------------------------------------------------
// Action result type
// ---------------------------------------------------------------------------

export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string };

// ---------------------------------------------------------------------------
// inviteUserAction
// ---------------------------------------------------------------------------

const inviteSchema = userCreateSchema.pick({
  condominiumId: true,
  email: true,
  name: true,
  phone: true,
  nif: true,
  role: true,
  locale: true,
  tenantUnitId: true,
});

export async function inviteUserAction(
  formData: z.input<typeof inviteSchema>,
): Promise<ActionResult<{ userId: string }>> {
  try {
    const caller = await requireAdmin();

    const parsed = inviteSchema.safeParse(formData);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Validation error.",
      };
    }

    const newUser = await inviteUser(prisma, {
      ...parsed.data,
      invitedBy: caller.id ?? caller.email ?? "unknown",
    });

    // Send Welcome email with magic link (non-blocking pattern).
    // We use a try/catch here so that a transient email failure does not roll
    // back the already-created user record — the admin can resend later.
    try {
      // Generate magic link URL for the Welcome email
      const magicLinkUrl = await generateMagicLinkUrl(prisma, newUser.email);

      // Fetch condominium details and unit identifier (if assigned)
      const condominium = await prisma.condominium.findUnique({
        where: { id: parsed.data.condominiumId },
        select: { name: true, address: true },
      });

      let unitIdentifier = "—";
      if (parsed.data.tenantUnitId) {
        const unit = await prisma.unit.findUnique({
          where: { id: parsed.data.tenantUnitId },
          select: { identifier: true },
        });
        unitIdentifier = unit?.identifier ?? "—";
      }

      // Send Welcome email via email service
      await sendEmail(prisma, {
        to: newUser.email,
        template: "WELCOME",
        locale: "pt", // Welcome email is bilingual; use pt as the locale
        condominiumId: parsed.data.condominiumId,
        recipientId: newUser.id,
        data: {
          recipientName: newUser.name,
          unitIdentifier,
          condominiumName: condominium?.name ?? "Condominium",
          condominiumAddress: condominium?.address,
          magicLinkUrl,
          expiresIn: getMagicLinkExpirationHours(),
        },
      });
    } catch (emailErr) {
      // Log but do not surface email errors as hard failures.
      console.error(
        "[inviteUserAction] Failed to send Welcome email:",
        emailErr,
      );
    }

    revalidatePath("/owners");
    return { success: true, data: { userId: newUser.id } };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// updateUserAction
// ---------------------------------------------------------------------------

const updateSchema = userUpdateSchema.pick({
  name: true,
  email: true,
  phone: true,
  nif: true,
  role: true,
  locale: true,
  tenantUnitId: true,
});

export async function updateUserAction(
  id: string,
  formData: z.infer<typeof updateSchema>,
): Promise<ActionResult<{ userId: string }>> {
  try {
    await requireAdmin();

    const parsed = updateSchema.safeParse(formData);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Validation error.",
      };
    }

    const before = await prisma.user.findUniqueOrThrow({ where: { id } });
    const updated = await updateUser(prisma, id, parsed.data);

    const isInvited = !before.isActive && before.invitedAt !== null;
    const emailChanged =
      parsed.data.email && parsed.data.email !== before.email;

    if (isInvited && emailChanged) {
      try {
        await signIn("email", {
          email: updated.email,
          callbackUrl: "/welcome",
          redirect: false,
        });
      } catch (emailErr) {
        console.error(
          "[updateUserAction] Failed to resend invitation email:",
          emailErr,
        );
      }
    }

    revalidatePath("/owners");
    return { success: true, data: { userId: updated.id } };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// deactivateUserAction
// ---------------------------------------------------------------------------

export async function deactivateUserAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    await deactivateUser(prisma, id);
    revalidatePath("/owners");
    return { success: true, data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// activateUserAction
// ---------------------------------------------------------------------------

export async function activateUserAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    await prisma.user.update({ where: { id }, data: { isActive: true } });
    revalidatePath("/owners");
    return { success: true, data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// deleteUserAction
// ---------------------------------------------------------------------------

export async function deleteUserAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    await deleteUser(prisma, id);
    revalidatePath("/owners");
    return { success: true, data: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// changeRoleAction
// ---------------------------------------------------------------------------

const changeRoleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["ADMIN", "OWNER", "TENANT", "VIEWER"]),
});

export async function changeRoleAction(
  userId: string,
  role: UserRole,
): Promise<ActionResult<{ userId: string }>> {
  try {
    await requireAdmin();

    const parsed = changeRoleSchema.safeParse({ userId, role });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Validation error.",
      };
    }

    const updated = await changeRole(
      prisma,
      parsed.data.userId,
      parsed.data.role as UserRole,
    );

    revalidatePath("/owners");
    return { success: true, data: { userId: updated.id } };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return { success: false, error: message };
  }
}
