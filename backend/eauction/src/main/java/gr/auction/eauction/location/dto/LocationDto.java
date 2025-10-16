package gr.auction.eauction.location.dto;


import java.math.BigDecimal;

public record LocationDto(
    String country,
    String city,
    String address,
    BigDecimal latitude,
    BigDecimal longitude
) {}