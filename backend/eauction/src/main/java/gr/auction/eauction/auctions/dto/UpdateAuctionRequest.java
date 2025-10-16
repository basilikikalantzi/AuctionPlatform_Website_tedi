package gr.auction.eauction.auctions.dto;

import jakarta.annotation.Nullable;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;

import gr.auction.eauction.location.dto.LocationDto;

public record UpdateAuctionRequest(
    @Nullable String title,
    @Nullable String description,
    @Nullable @Positive BigDecimal firstBid,
    @Nullable @Positive BigDecimal buyPrice,
    @Nullable OffsetDateTime started,  
    @Nullable OffsetDateTime ends,
    @Nullable List<String> categories,
    @Nullable LocationDto location
) {}
