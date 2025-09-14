import { Module } from '@nestjs/common';
import { GeoLocationService } from './geo-location.service';
import { GeoLocationResolver } from './geo-location.resolver';

@Module({
  providers: [GeoLocationService, GeoLocationResolver],
  exports: [GeoLocationService],
})
export class GeoLocationModule {}
