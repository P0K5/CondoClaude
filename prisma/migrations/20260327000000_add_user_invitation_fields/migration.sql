-- Migration: add invitedAt and invitedBy fields to User
-- Part of issue #39 — user service layer with invitation flow

ALTER TABLE "User" ADD COLUMN "invitedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "invitedBy" TEXT;
