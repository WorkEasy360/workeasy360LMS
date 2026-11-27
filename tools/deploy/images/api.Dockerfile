# LMS api image for the shared production host (ECR workeasy360/lms/api). It uses the same recipe and the same
# base as the first release (9fd7d6b). Build it with tools/deploy/images/build-images.sh; its build context holds
# backend.jar built from the release commit. The image carries no settings: APP_PROFILE, DB_*, JWT_SECRET,
# CORS_ORIGINS, FILE_STORAGE_PATH and the rest come from the server's deploy configuration when the container starts.
FROM eclipse-temurin:21.0.13_9-jre@sha256:ca73b4d3961703d6d7830a4361f49ef0478f8f28b39defc07bb72f4cc7f834f6
RUN groupadd --system app && useradd --system --gid app --home /app app
WORKDIR /app
COPY --chmod=644 backend.jar /app/application.jar
USER app
EXPOSE 8080
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70 -XX:+ExitOnOutOfMemoryError"
ENTRYPOINT ["java", "-jar", "/app/application.jar"]
