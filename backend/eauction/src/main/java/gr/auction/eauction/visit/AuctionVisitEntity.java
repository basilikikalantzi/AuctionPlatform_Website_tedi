package gr.auction.eauction.visit;

// package your.package.here;

import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;

@Entity
@Table(name = "views")
public class AuctionVisitEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Integer userId;

    @Column(name = "auction_id", nullable = false)
    private Long auctionId;

    // Maps MySQL DATETIME to Java Instant. @CreationTimestamp sets the value to now() if not provided.
    @CreationTimestamp
    @Column(name = "viewed_at", nullable = false, columnDefinition = "datetime")
    private Instant viewedAt;

    @Column(name = "session_id", length = 64)
    private String sessionId;

    @Column(name = "user_agent", length = 255)
    private String userAgent;

    // Stores IPv4/IPv6 address as VARBINARY(16)
    @Column(name = "ip", columnDefinition = "varbinary(16)")
    private byte[] ip;

    public AuctionVisitEntity() {}

    public AuctionVisitEntity(Integer userId,
                              Long auctionId,
                              Instant viewedAt,
                              String sessionId,
                              String userAgent,
                              byte[] ip) {
        this.userId = userId;
        this.auctionId = auctionId;
        this.viewedAt = viewedAt;
        this.sessionId = sessionId;
        this.userAgent = userAgent;
        this.ip = ip;
    }

    // Getters / Setters

    public Long getId() {
        return id;
    }

    public Integer getUserId() {
        return userId;
    }

    public void setUserId(Integer userId) {
        this.userId = userId;
    }

    public Long getAuctionId() {
        return auctionId;
    }

    public void setAuctionId(Long auctionId) {
        this.auctionId = auctionId;
    }

    public Instant getViewedAt() {
        return viewedAt;
    }

    public void setViewedAt(Instant viewedAt) {
        this.viewedAt = viewedAt;
    }

    public String getSessionId() {
        return sessionId;
    }

    public void setSessionId(String sessionId) {
        this.sessionId = sessionId;
    }

    public String getUserAgent() {
        return userAgent;
    }

    public void setUserAgent(String userAgent) {
        this.userAgent = userAgent;
    }

    public byte[] getIp() {
        return ip;
    }

    public void setIp(byte[] ip) {
        this.ip = ip;
    }
}
