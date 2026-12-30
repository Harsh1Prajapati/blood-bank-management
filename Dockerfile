# Base image
FROM python:3.12-slim

# Working folder inside the container
WORKDIR /app

# Install the packages
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy the rest of the code
COPY . .

# The app runs on port 5000
EXPOSE 5000

# Start the app and accept connections from outside the container
ENV HOST=0.0.0.0
CMD ["python", "app.py"]
