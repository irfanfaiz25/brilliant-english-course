ALTER TABLE "units" ALTER COLUMN "latitude" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "units" ALTER COLUMN "longitude" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "units" ALTER COLUMN "opens_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "units" ALTER COLUMN "closes_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "course_name" varchar(120) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_coordinates_pair" CHECK (("units"."latitude" is null) = ("units"."longitude" is null));