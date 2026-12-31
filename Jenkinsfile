pipeline {
    agent any

    environment {
        // Jenkins keeps the password. It is never written in this file.
        ADMIN = credentials('lifelink-admin')
    }

    stages {
        stage('Test') {
            steps {
                bat 'python -m venv .venv'
                bat '.venv\\Scripts\\pip install -q -r requirements-dev.txt'
                bat '.venv\\Scripts\\ruff check .'
                bat '.venv\\Scripts\\pytest -q'
            }
        }

        stage('Build') {
            steps {
                bat 'docker build -t lifelink:%BUILD_NUMBER% -t lifelink:latest .'
            }
        }

        stage('Deploy') {
            steps {
                // Remove the old container so that port 5000 is free. The data stays in the volume.
                catchError(buildResult: 'SUCCESS', stageResult: 'SUCCESS') {
                    bat 'docker rm -f lifelink'
                }
                bat 'docker run -d --name lifelink --restart unless-stopped -p 5000:5000 -v lifelink-data:/data -e ADMIN_USERNAME=%ADMIN_USR% -e ADMIN_PASSWORD=%ADMIN_PSW% lifelink:latest'
            }
        }
    }
}
