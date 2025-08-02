-- CreateTable
CREATE TABLE "public"."image_data" (
    "id" SERIAL NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "user_id" TEXT NOT NULL,
    "original_width" INTEGER NOT NULL,
    "original_height" INTEGER NOT NULL,
    "image_url" TEXT,
    "task_id" TEXT,
    "status" TEXT NOT NULL,

    CONSTRAINT "image_data_pkey" PRIMARY KEY ("id")
);
