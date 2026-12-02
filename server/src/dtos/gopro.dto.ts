import { createZodDto } from 'nestjs-zod';
import z from 'zod';

// The shape of `GoproData` in src/utils/gopro/derive.ts, which is what the asset_gopro table stores.

const double = () => z.number().meta({ format: 'double' });
const seconds = () => double().describe('Seconds from the start of the video');
const perSecond = () => z.array(double().nullable());

const GoproHilightSchema = z
  .object({
    time: z.int().min(0).describe('Milliseconds from the start of the video'),
    hmmt: z.boolean().describe('Listed in the HMMT box of the file'),
    hlmt: z.boolean().describe('Listed in the HLMT records of the file'),
    type: z.string().nullable().describe('HLMT type, e.g. MANL for a manual HiLight'),
  })
  .meta({ id: 'GoproHilightDto' });

const GoproCameraSchema = z
  .object({
    model: z.string().nullable().describe('Camera model'),
    serial: z.string().nullable().describe('Camera serial number'),
    firmware: z.string().nullable().describe('Firmware version'),
  })
  .meta({ id: 'GoproCameraDto' });

const GoproGpsTimeSchema = z
  .object({
    start: z.int().describe('GPS time of the first frame, in milliseconds since the Unix epoch (UTC)'),
    end: z.int().describe('GPS time of the last frame, in milliseconds since the Unix epoch (UTC)'),
  })
  .meta({ id: 'GoproGpsTimeDto' });

const GoproGpsSummarySchema = z
  .object({
    distance: double().describe('Distance along the ground in metres'),
    ascent: double().describe('Total climb in metres'),
    descent: double().describe('Total descent in metres'),
    maxAltitude: double().describe('Highest altitude in metres'),
    minAltitude: double().describe('Lowest altitude in metres'),
    maxSpeed: double().describe('Top speed in m/s'),
    averageSpeed: double().describe('Average speed in m/s'),
  })
  .meta({ id: 'GoproGpsSummaryDto' });

const GoproTrackSchema = z
  .object({
    t: z.array(double()).describe('Seconds from the start of the video'),
    latitude: z.array(double()).describe('Latitude in degrees'),
    longitude: z.array(double()).describe('Longitude in degrees'),
    altitude: z.array(double()).describe('Altitude in metres'),
    speed: z.array(double()).describe('Speed in m/s'),
    distance: z.array(double()).describe('Metres travelled since the first point'),
  })
  .describe('GPS track, about three points per second; all arrays have the same length')
  .meta({ id: 'GoproTrackDto' });

const GoproSeriesSchema = z
  .object({
    gMax: perSecond().describe('Highest acceleration in g'),
    audioRms: perSecond().describe('Audio level (RMS) in dBFS'),
    audioPeak: perSecond().describe('Audio level (peak) in dBFS'),
    lean: perSecond().describe('Sideways tilt in degrees, relative to how the camera is usually held'),
    wind: perSecond().describe('Wind meter, 0 to 100'),
    micWet: perSecond().describe('1 when the microphone is wet'),
  })
  .describe('One value per second of video; null where the sensor has no reading')
  .meta({ id: 'GoproSeriesDto' });

const GoproAirtimeSchema = z
  .object({
    t: seconds().describe('Take-off time in seconds'),
    duration: double().describe('Time in the air in seconds'),
  })
  .meta({ id: 'GoproAirtimeDto' });

const GoproImpactSchema = z
  .object({ t: seconds(), g: double().describe('Peak acceleration in g') })
  .meta({ id: 'GoproImpactDto' });

const GoproLoudSchema = z
  .object({ t: seconds(), db: double().describe('Peak audio level in dBFS') })
  .meta({ id: 'GoproLoudDto' });

const GoproCrashSchema = z
  .object({
    t: seconds(),
    g: double().describe('Biggest impact of the crash in g'),
    speedBefore: double().describe('Speed before the crash in m/s'),
  })
  .meta({ id: 'GoproCrashDto' });

const GoproEventsSchema = z
  .object({
    airtime: z.array(GoproAirtimeSchema),
    impacts: z.array(GoproImpactSchema),
    loud: z.array(GoproLoudSchema).describe('The loudest moments'),
    crashes: z.array(GoproCrashSchema).describe('Suspected crashes'),
  })
  .meta({ id: 'GoproEventsDto' });

const GoproStatsSchema = z
  .object({
    maxG: double().nullable().describe('Highest acceleration in g, smoothed'),
    rawPeakG: double().nullable().describe('Highest acceleration in g, unsmoothed'),
    airtimeTotal: double().describe('Total time in the air in seconds'),
    airtimeLongest: double().describe('Longest time in the air in seconds'),
    audioPeak: double().nullable().describe('Loudest audio level in dBFS'),
  })
  .meta({ id: 'GoproStatsDto' });

const GoproDataSchema = z
  .object({
    duration: double().describe('Video length in seconds'),
    timeLapse: z.boolean().describe('A second of video is more than a second of real time'),
    muid: z.string().nullable().describe('GoPro media ID as hex'),
    camera: GoproCameraSchema,
    settings: z
      .record(z.string(), z.union([z.string(), double(), z.array(double())]))
      .describe('Camera settings by GPMF key'),
    hilights: z.array(GoproHilightSchema),
    gpsTime: GoproGpsTimeSchema.nullable().describe('Null when the GPS never told the time'),
    gps: GoproGpsSummarySchema.nullable().describe('Null when there is no usable GPS track'),
    track: GoproTrackSchema.nullable().describe('Null when there is no usable GPS track'),
    series: GoproSeriesSchema.nullable().describe('Null when the video has no sensor data'),
    events: GoproEventsSchema,
    stats: GoproStatsSchema,
  })
  .meta({ id: 'GoproDataDto' });

const AssetGoproResponseSchema = z
  .object({
    gopro: GoproDataSchema.nullable().describe('Null when the asset has no GoPro data'),
  })
  .meta({ id: 'AssetGoproResponseDto' });

export class AssetGoproResponseDto extends createZodDto(AssetGoproResponseSchema) {}
