CREATE TABLE "GuideBusinessConnection" (
  "guideId" INTEGER NOT NULL PRIMARY KEY,
  "oauthClientId" TEXT NOT NULL,
  "refreshToken" TEXT NOT NULL,
  "accessToken" TEXT,
  "accessTokenExpiresAt" DATETIME,
  "accountName" TEXT,
  "locationName" TEXT,
  "locationTitle" TEXT,
  "placeId" TEXT,
  "mapsUrl" TEXT,
  "writeReviewUrl" TEXT,
  "connectedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "GuideBusinessConnection_guideId_fkey" FOREIGN KEY ("guideId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
