package gr.auction.eauction.auth.dto;

import jakarta.validation.constraints.*;

public record RegisterRequest(
  @NotBlank @Size(min=3, max=50) String username,
  @NotBlank @Size(min=8, max=100) String password,
  @NotBlank @Size(min=8, max=100) String confirmPassword,
  @NotBlank @Email String email,
  @NotBlank String firstName,
  @NotBlank String lastName,
  @Pattern(regexp="^\\+?[0-9\\- ]{6,20}$", message="invalid phone") String phone,
  @NotBlank String address,
  @Pattern(regexp="^\\d{9}$", message="AFM must be 9 digits") String afm,
  @NotBlank String country,         
  @NotBlank String city,           
  @Pattern(regexp="(?i)^(visitor|bidder|seller)$", message="invalid role") String role
) {}
