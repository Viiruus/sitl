ALTER TABLE "Aventure" ADD COLUMN "formatSeance" TEXT;
ALTER TABLE "Aventure" ADD COLUMN "forfaitDebut" TEXT;
ALTER TABLE "Aventure" ADD COLUMN "forfaitFin" TEXT;
ALTER TABLE "AventureSession" ADD COLUMN "inscriptionForfait" BOOLEAN NOT NULL DEFAULT false;
