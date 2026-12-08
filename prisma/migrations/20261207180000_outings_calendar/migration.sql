ALTER TABLE "Aventure" ADD COLUMN "offreType" TEXT NOT NULL DEFAULT 'SORTIE';
ALTER TABLE "Aventure" ADD COLUMN "nombreSeances" INTEGER;
ALTER TABLE "Aventure" ADD COLUMN "periodeJours" INTEGER;
ALTER TABLE "AventureSession" ADD COLUMN "creeALaDemande" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AventureSession" ADD COLUMN "googleEventId" TEXT;
ALTER TABLE "AventureSession" ADD COLUMN "googleCalendarId" TEXT;
ALTER TABLE "AventureSession" ADD COLUMN "premiereSeanceFin" DATETIME;
CREATE TABLE "GuideCalendarConnection" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "guideId" INTEGER NOT NULL,
  "refreshToken" TEXT NOT NULL,
  "accessToken" TEXT,
  "accessTokenExpiresAt" DATETIME,
  "calendarId" TEXT NOT NULL DEFAULT 'primary',
  "busyCalendarIds" JSONB NOT NULL,
  "availability" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "connectedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "GuideCalendarConnection_guideId_fkey" FOREIGN KEY ("guideId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "GuideCalendarConnection_guideId_key" ON "GuideCalendarConnection"("guideId");
